import { ExperienceDisplay } from "./display-locale.ts";
import { readVideoReferenceIntent } from "./video-reference.ts";
import { readModel3dReferenceIntent } from "./model3d-reference.ts";
import { sceneCharacterLabel, sceneKnowledgeLabel } from "./scene-context.ts";
import { readExperienceImageRatio } from "./image-ratio.ts";
import { withExperienceReportFlag } from "./host-route.ts";
import type { DecisionValue, ExperienceValue, Interaction } from "./contracts.ts";
import type { ExperienceIntakeRuntime } from "./intake-runtime.ts";
import { experienceOutputSettings, type ExperienceNativeHostAdapter, type ExperienceNativeHostSession } from "./native-host.ts";
import { Model3dReferencePicker, VideoReferencePicker, VideoReferencePreview } from "./model3d-reference-picker.ts";
import { platformSession } from "../platform/session-controller.ts";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const item = document.createElement(tag); if (text !== undefined) item.textContent = text; if (className) item.className = className; return item;
}
export const issueText = (code: string) => ({ project_intake_unconfirmed: "Save not confirmed; check the original request", project_intake_original_unavailable: "Original save receipt is incomplete or unavailable", video_reference_not_ready: "Image check required", video_reference_source_unavailable: "Image unavailable", video_reference_source_changed: "Image changed", video_reference_commit_proof_too_large: "Image context limit", required: "Required", model3d_reference_not_ready: "Check the selected reference or choose Text only", model3d_reference_source_unavailable: "Reference unavailable", model3d_reference_source_changed: "Reference changed; original Save was not confirmed", model3d_reference_commit_proof_too_large: "Reference context exceeds safe Save limits", text_limit: "Text limit", experience_release_changed: "Definition changed", experience_auth_required: "Sign in required", authentication_required: "Sign in required", consent_required: "Consent required", personal_author_required: "Personal author access required", insufficient_role: "Access unavailable", project_intake_authority_changed: "Access changed", experience_save_unconfirmed: "Save status unavailable", experience_review_stale: "Review changed", experience_draft_unavailable: "Draft unavailable", experience_resume_invalid: "Draft unavailable", experience_intent_conflict: "Request conflict", creator_required: "Creator access required", forbidden: "Access unavailable", experience_draft_expired: "Draft expired", experience_result_mismatch: "Receipt mismatch" }[code] ?? "Unavailable");
const phaseText = (phase: string) => ({ setup: "Draft", preparing: "Checking", review: "Review", submitting: "Saving", complete: "Document saved", uncertain: "Status unavailable" }[phase] ?? "Unavailable");
const button = (label: string, action: () => void, primary = false) => { const item = el("button", label, primary ? "experience-button primary" : "experience-button"); item.type = "button"; item.addEventListener("click", action); return item; };

/** Native controls preserve IME composition, text selection, OS zoom and keyboard semantics. */
export class ExperienceView {
  readonly runtime: ExperienceIntakeRuntime;
  #root: HTMLElement;
  #stage = el("section", undefined, "experience-stage");
  #controls = el("section", undefined, "experience-controls");
  #status = el("span");
  #actions = el("div", undefined, "experience-actions");
  #previousPhase = "";
  #fields = new Map<string, HTMLTextAreaElement>();
  #errors = new Map<string, HTMLElement>();
  #choices = new Map<string, Map<string, HTMLButtonElement>>();
  #composing = false;
  #sceneKnowledgeContext?: HTMLElement;
  #referencePicker?: Model3dReferencePicker | VideoReferencePicker;
  #retainedPreview?: VideoReferencePreview;
  #unsubscribe: () => void;
  #unsubscribeDisplay: () => void;
  #display: ExperienceDisplay;
  #abort = new AbortController();
  #adapter?: ExperienceNativeHostAdapter;
  #session?: ExperienceNativeHostSession;
  #mounted = false;
  #disposed = false;
  constructor(root: HTMLElement, runtime: ExperienceIntakeRuntime, adapter?: ExperienceNativeHostAdapter, display = new ExperienceDisplay()) {
    this.#root = root; this.runtime = runtime; this.#adapter = adapter; this.#display = display;
    const header = el("header", undefined, "experience-heading");
    const heading = el("div"); heading.append(el("span", "Forma", "experience-brand"), this.#message("h1", runtime.release.output.label), ["storyboard", "audio"].includes(runtime.release.output.output) ? this.#message("p", "Planned output: {scope}", undefined, () => ({ scope: display.translate(runtime.release.output.result) })) : this.#message("p", runtime.release.output.result));
    const signOut = this.#message("button", "Sign out", "experience-button");
    signOut.type = "button";
    signOut.dataset.action = "sign-out";
    signOut.addEventListener("click", () => { void platformSession.signOut(); });
    header.append(heading, signOut);
    display.bindAttribute(this.#stage, "aria-label", "Direction preview"); display.bindAttribute(this.#controls, "aria-label", "Decisions");
    const workspace = el("div", undefined, "experience-workspace");
    if (runtime.release.output.output === "scene") {
      // Authoring comes first in both the visual and assistive reading order.
      workspace.classList.add("experience-scene-workspace"); workspace.append(this.#controls, this.#stage);
    } else if (["audio", "video"].includes(runtime.release.output.output)) workspace.append(this.#controls, this.#stage);
    else workspace.append(this.#stage, this.#controls);
    this.#status.setAttribute("role", "status"); this.#status.setAttribute("aria-live", "polite"); this.#status.setAttribute("aria-atomic", "true");
    const footer = el("footer", undefined, "experience-footer"); footer.append(this.#status, this.#actions);
    this.#root.replaceChildren(header, workspace, footer);
    this.#unsubscribeDisplay = display.subscribe(() => display.refresh(this.#root));
    this.#unsubscribe = runtime.subscribe(() => this.#update());
    // Entry starts saved-draft resume synchronously after construction. Defer
    // initial setup so reopening never briefly exposes editable controls.
    if (runtime.state.phase === "setup") queueMicrotask(() => this.#update()); else this.#update();
  }
  #value(id: string): ExperienceValue { return this.runtime.state.draft.values[id].value; }
  #message<K extends keyof HTMLElementTagNameMap>(tag: K, source: string, className?: string, values?: Record<string, string | number> | (() => Record<string, string | number>)): HTMLElementTagNameMap[K] {
    return this.#display.bindText(el(tag, undefined, className), source, values);
  }
  #button(source: string, action: () => void, primary = false) { return this.#display.bindText(button("", action, primary), source); }
  #description(entry: DecisionValue, interaction: Interaction, empty = "") {
    const value = entry.value;
    if (interaction.kind === "ratio") { const ratio = readExperienceImageRatio(value); return ratio ? el("dd", `${ratio.width}:${ratio.height}`) : this.#message("dd", "Required"); }
    if (typeof value === "string") {
      const option = interaction.options?.find(option => option.value === value);
      return option ? this.#message("dd", option.label) : el("dd", value || empty);
    }
    return el("dd", Array.isArray(value) ? value.map(item => item.text).join(" → ") : empty);
  }
  #knowledgeDescription() {
    return this.#value("knowledge") === "both" ? this.#message("dd", "Both · {first} / {second}", undefined, { first: sceneCharacterLabel(this.runtime.state.draft.values, "A"), second: sceneCharacterLabel(this.runtime.state.draft.values, "B") }) : el("dd", sceneKnowledgeLabel(this.runtime.state.draft.values, this.#value("knowledge")));
  }
  #textField(path: string, label: string, value: string, maxLength: number, changed: (text: string) => void, values?: Record<string, string | number> | (() => Record<string, string | number>)) {
    const wrap = el("div", undefined, "experience-field"), id = `experience-${path}`;
    const caption = this.#message("label", label, undefined, values); caption.htmlFor = id;
    const input = el("textarea"); input.id = id; input.name = path; input.value = value; input.maxLength = maxLength; input.rows = 3; input.dir = "auto";
    const error = el("small", "", "experience-error"); error.id = `${id}-error`; input.setAttribute("aria-describedby", error.id);
    this.#fields.set(path, input); this.#errors.set(path, error);
    input.addEventListener("compositionstart", () => { this.#composing = true; });
    input.addEventListener("compositionend", () => { this.#composing = false; changed(input.value); });
    input.addEventListener("input", event => { if (!(event as InputEvent).isComposing && !this.#composing) changed(input.value); });
    wrap.append(caption, input, error); return wrap;
  }
  #setup() {
    this.#retainedPreview?.dispose(); this.#retainedPreview = undefined;
    this.#stage.hidden = false; this.#stage.parentElement?.classList.remove("experience-video-retained");
    this.#referencePicker?.dispose(); this.#referencePicker = undefined;
    this.#controls.replaceChildren(); this.#sceneKnowledgeContext = undefined;
    if (this.runtime.release.output.output === "image") this.#controls.append(this.#message("p", "Reference image unavailable", "experience-reference-status"));
    if (this.runtime.release.output.output === "model3d") {
      this.#referencePicker = new Model3dReferencePicker((selection, ready) => this.runtime.changeReference(selection, ready), readModel3dReferenceIntent(this.runtime.state.draft.reference) ?? undefined, undefined, this.#display);
      this.#controls.append(this.#referencePicker.element);
    }
    if (this.runtime.release.output.output === "video") {
      this.#referencePicker = new VideoReferencePicker((selection, ready) => this.runtime.changeReference(selection, ready), readVideoReferenceIntent(this.runtime.state.draft.reference) ?? undefined, undefined, this.#display);
      this.#controls.append(this.#referencePicker.element);
    }
    if (this.runtime.release.output.output === "storyboard") this.#controls.append(this.#message("p", "Describe the key moments in order and the framing and composition to carry across four frames. Text-only intake; reference files are unavailable here.", "experience-reference-status"));
    if (this.runtime.release.output.output === "audio") this.#controls.append(this.#message("p", "Describe the music you want and how it develops. Instrumental only, with no lyrics or spoken voice. Target duration: about 20 seconds.", "experience-reference-status"));
    this.#fields.clear(); this.#errors.clear(); this.#choices.clear();
    let sceneCharacter: HTMLFieldSetElement | undefined;
    for (const decision of this.runtime.release.definition.decisions) {
      const interaction = this.runtime.release.interactions[decision.id], label = this.runtime.release.copy[decision.labelKey];
      if (interaction.kind === "source") {
        const sceneParticipant = this.runtime.release.output.output === "scene" && ["characterA", "goalA", "characterB", "goalB"].includes(decision.id);
        const sceneName = sceneParticipant && decision.id.startsWith("character");
        const field = this.#textField(decision.id, sceneParticipant ? sceneName ? "Name" : "Goal" : label, this.#value(decision.id) as string, interaction.maxLength, value => this.runtime.change(decision.id, value));
        if (sceneParticipant) {
          const input = this.#fields.get(decision.id)!;
          if (sceneName) this.#display.bindAttribute(input, "aria-label", "{label} name", () => ({ label: this.#display.translate(label) }));
          else this.#display.bindAttribute(input, "aria-label", label);
          // Keep native composition and retained multiline values; names need less initial space.
          if (sceneName) { input.rows = 1; input.classList.add("experience-short-text"); }
          if (decision.id.startsWith("character")) {
            sceneCharacter = el("fieldset", undefined, "experience-scene-character"); sceneCharacter.append(this.#message("legend", label)); this.#controls.append(sceneCharacter);
          }
          sceneCharacter!.append(field);
        } else this.#controls.append(field);
      } else if (interaction.kind === "ratio" && interaction.ratios) {
        const fieldset = el("fieldset"), choices = el("div", undefined, "experience-choices experience-ratios"), registered = new Map<string, HTMLButtonElement>();
        fieldset.append(this.#message("legend", label));
        for (const ratio of interaction.ratios) {
          const item = this.#button(ratio.label, () => this.runtime.change(decision.id, { width: ratio.width, height: ratio.height }));
          this.#display.bindAttribute(item, "aria-label", ratio.label); registered.set(`${ratio.width}:${ratio.height}`, item); choices.append(item);
        }
        const error = el("small", "", "experience-error"); error.id = `experience-${decision.id}-error`; fieldset.setAttribute("aria-describedby", error.id); this.#errors.set(decision.id, error);
        this.#choices.set(decision.id, registered); fieldset.append(choices, error); this.#controls.append(fieldset);
      } else if (interaction.options) {
        const fieldset = el("fieldset"), choices = el("div", undefined, "experience-choices"), registered = new Map<string, HTMLButtonElement>();
        fieldset.append(this.#message("legend", label));
        for (const option of interaction.options) {
          const item = this.#button(option.label, () => this.runtime.change(decision.id, option.value)); registered.set(option.value, item); choices.append(item);
        }
        if (this.runtime.release.output.output === "scene" && decision.id === "knowledge") {
          this.#sceneKnowledgeContext = el("dl", undefined, "experience-summary"); fieldset.append(this.#sceneKnowledgeContext);
        }
        this.#choices.set(decision.id, registered); fieldset.append(choices); this.#controls.append(fieldset);
      } else if (interaction.kind === "order") {
        const fieldset = el("fieldset"), list = el("ol", undefined, "experience-evidence"); fieldset.append(this.#message("legend", label));
        const values = this.#value(decision.id) as Array<{ id: string; text: string }>;
        const reorder = (id: string, delta: -1 | 1, active: HTMLButtonElement) => {
          if (this.#composing) return;
          const next = structuredClone(this.#value(decision.id)) as Array<{ id: string; text: string }>, index = next.findIndex(item => item.id === id), target = index + delta;
          if (index < 0 || target < 0 || target >= next.length) return;
          [next[index], next[target]] = [next[target], next[index]];
          if (!this.runtime.change(decision.id, next)) return;
          for (const item of next) { const node = Array.from(list.children).find(node => (node as HTMLElement).dataset.evidenceId === item.id); if (node) list.append(node); }
          updateOrder(); active.focus(); this.#display.bindText(this.#status, "Evidence {number}", () => ({ number: this.#display.number(target + 1) }));
        };
        const updateOrder = () => Array.from(list.children).forEach((child, index) => {
          const node = child as HTMLElement, label = node.querySelector("label")!, up = node.querySelector<HTMLButtonElement>('[data-move="up"]')!, down = node.querySelector<HTMLButtonElement>('[data-move="down"]')!;
          this.#display.bindText(label, "Evidence {number}", () => ({ number: this.#display.number(index + 1) }));
          // Keep focused controls available; aria-disabled avoids focus loss at boundaries.
          up.setAttribute("aria-disabled", String(index === 0)); down.setAttribute("aria-disabled", String(index === list.children.length - 1));
          this.#display.bindAttribute(up, "aria-label", "Move evidence {number} up", () => ({ number: this.#display.number(index + 1) })); this.#display.bindAttribute(down, "aria-label", "Move evidence {number} down", () => ({ number: this.#display.number(index + 1) }));
        });
        for (const [index, value] of values.entries()) {
          const item = el("li"); item.dataset.evidenceId = value.id;
          item.append(this.#textField(`${decision.id}.${value.id}.text`, "Evidence {number}", value.text, interaction.maxLength, text => {
            const next = (this.#value(decision.id) as Array<{ id: string; text: string }>).map(entry => entry.id === value.id ? { ...entry, text } : entry); this.runtime.change(decision.id, next);
          }, () => ({ number: this.#display.number(index + 1) })));
          const actions = el("div", undefined, "experience-actions"), up = this.#button("Up", () => reorder(value.id, -1, up)), down = this.#button("Down", () => reorder(value.id, 1, down));
          up.dataset.move = "up"; down.dataset.move = "down"; actions.append(up, down); item.append(actions); list.append(item);
        }
        updateOrder(); fieldset.append(list); this.#controls.append(fieldset);
      }
    }
  }
  #preview() {
    const heading = el("div", undefined, "experience-stage-heading"); heading.append(this.#message("span", ["audio", "video"].includes(this.runtime.release.output.output) ? "Planned intent" : "Direction preview"), this.#message("span", this.runtime.release.output.output === "video" ? "No video generated" : this.runtime.release.output.output === "audio" ? "No audio generated" : "Illustrative"));
    this.#stage.replaceChildren(heading);
    if (this.runtime.release.output.output === "image") {
      const spatial = el("div", undefined, "experience-spatial"); spatial.dataset.anchor = this.#value("composition") as string; spatial.dataset.lighting = this.#value("lighting") as string;
      const ratio = readExperienceImageRatio(this.#value("ratio"));
      spatial.dataset.ratio = ratio ? "selected" : "unselected";
      if (ratio) { spatial.style.aspectRatio = `${ratio.width}/${ratio.height}`; spatial.style.setProperty("--experience-ratio", String(ratio.width / ratio.height)); }
      else this.#stage.append(this.#message("span", "Ratio required", "experience-ratio-status"));
      spatial.append(this.#value("subject") ? el("span", this.#value("subject") as string, "experience-subject") : this.#message("span", "Subject", "experience-subject")); this.#stage.append(spatial);
    } else if (this.runtime.release.output.output === "video") {
      this.#stage.append(this.#message("h2", "4 seconds · 480p · Silent"), this.#summary(), this.#message("p", "Generation unavailable", "experience-reference-status"));
    } else if (this.runtime.release.output.output === "audio") {
      this.#stage.append(this.#message("h2", "Instrumental track · about 20 seconds"), this.#summary(), this.#message("p", "Saving creates musical direction in a Document. Continue to review cost and source transfer before creating audio. The 20-second target is a request, not a measured recording.", "experience-reference-status"));
    } else if (this.runtime.release.output.output === "storyboard") {
      this.#stage.append(this.#message("h2", "Four-frame storyboard"), this.#summary(), this.#message("p", "These are authored directions, not generated frames. Saving creates Document context for a four-frame storyboard; it does not authorize generation. After saving, Continue to review cost and source transfer. Creation requires separate approval.", "experience-reference-status"));
    } else if (this.runtime.release.output.output === "model3d") {
      this.#stage.append(this.#message("h2", "One static GLB object"), this.#summary(), this.#message("p", "Saving creates Document context, not a 3D file. A selected reference is rechecked before Save; it does not authorize generation. After saving, Continue to review cost and source transfer. Creation requires separate approval.", "experience-reference-status"));
    } else if (this.runtime.release.output.output === "short_story") {
      const structure = el("ol", undefined, "experience-story-structure");
      this.#display.bindAttribute(structure, "aria-label", "Story structure");
      const ending = this.runtime.release.interactions.ending.options?.find(option => option.value === this.#value("ending"))?.label ?? "";
      const panels = [
        { label: "Character / Goal", rows: [["Character", this.#value("character")], ["Goal", this.#value("goal")]] },
        { label: "Obstacle", rows: [["Obstacle", this.#value("obstacle")]] },
        { label: "Decision / Ending", rows: [["Decision", this.#value("decision")], ["Ending", ending]] },
      ];
      for (const [index, panel] of panels.entries()) {
        const item = el("li"), facts = el("dl"); item.append(this.#message("h2", "{number}. {label}", undefined, () => ({ number: this.#display.number(index + 1), label: this.#display.translate(panel.label) })));
        for (const [label, value] of panel.rows) { const row = el("div"); row.append(this.#message("dt", String(label)), label === "Ending" ? this.#message("dd", String(value) || "—") : el("dd", String(value) || "—")); facts.append(row); }
        item.append(facts); structure.append(item);
      }
      this.#stage.append(structure);
    } else if (this.runtime.release.output.output === "scene") {
      const relation = el("div", undefined, "experience-scene-relation"), characters = el("div", undefined, "experience-scene-characters");
      for (const participant of ["A", "B"] as const) {
        const card = el("section", undefined, "experience-scene-character"), knows = this.#value("knowledge") === "both" || this.#value("knowledge") === participant.toLowerCase();
        card.append(el("h2", sceneCharacterLabel(this.runtime.state.draft.values, participant)), this.#value(`goal${participant}`) ? el("p", this.#value(`goal${participant}`) as string) : this.#message("p", "Goal"), this.#message("span", knows ? "Secret known" : "Secret unknown")); characters.append(card);
      }
      const details = el("dl", undefined, "experience-summary");
      for (const id of ["secret", "location", "tension"]) {
        const decision = this.runtime.release.definition.decisions.find(item => item.id === id)!, row = el("div");
        row.append(this.#message("dt", this.runtime.release.copy[decision.labelKey]), this.#description(this.runtime.state.draft.values[id], this.runtime.release.interactions[id], "—")); details.append(row);
      }
      relation.append(characters, details); this.#stage.append(relation);
    } else {
      const strip = el("ol", undefined, "experience-slide-strip"), claim = this.#value("claim") as string;
      strip.tabIndex = 0; this.#display.bindAttribute(strip, "aria-label", "Direction preview · 5 slides");
      const rows = [{ label: "Claim", text: claim }, ...(this.#value("evidence") as Array<{ id: string; text: string }>).map(item => ({ label: "Evidence", text: item.text })), { label: "Conclusion", text: claim }];
      for (const [index, row] of rows.entries()) { const slide = el("li"); slide.append(this.#message("span", "{number} · {label}", undefined, () => ({ number: this.#display.number(index + 1, { minimumIntegerDigits: 2 }), label: this.#display.translate(row.label) })), el("p", row.text || "—")); strip.append(slide); }
      this.#stage.append(strip);
    }
  }
  #summary() {
    const list = el("dl", undefined, "experience-summary");
    for (const decision of this.runtime.release.definition.decisions) { const row = el("div"); row.append(this.#message("dt", this.runtime.release.copy[decision.labelKey]), this.runtime.release.output.output === "scene" && decision.id === "knowledge" ? this.#knowledgeDescription() : this.#description(this.runtime.state.draft.values[decision.id], this.runtime.release.interactions[decision.id])); list.append(row); }
    if (this.runtime.release.output.output === "model3d") {
      const reference = this.runtime.state.draft.reference, row = el("div");
      row.append(this.#message("dt", "Reference"), !this.runtime.referenceReady ? this.#message("dd", "Selected reference is not ready") : reference ? this.#message("dd", "{kind} · SHA-256 {hash}", undefined, () => ({ kind: this.#display.translate("kind" in reference && reference.kind === "saved-model-view" ? "Saved 3D view" : "Image"), hash: reference.sha256 })) : this.#message("dd", "Text only"));
      list.append(row);
    }
    if (this.runtime.release.output.output === "video" && !this.#retainedPreview) {
      const reference = this.runtime.state.draft.reference, row = el("div");
      row.append(this.#message("dt", "Image"), this.#message("dd", !reference ? "Required" : !this.runtime.referenceReady ? "Check required" : "Selected image"));
      list.append(row);
    }
    return list;
  }
  #review = async () => {
    if (this.#composing) return;
    await this.runtime.prepare();
    const first = this.runtime.state.issues[0];
    if (!first) return;
    if (first.path === "$reference") this.#referencePicker?.focus();
    else {
      const field = this.#fields.get(first.path);
      if (field) {
        field.focus({ preventScroll: true });
        // Reveal the associated label and published error with the retained control.
        field.parentElement?.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });
      } else this.#choices.get(first.path)?.values().next().value?.focus();
    }
  };
  #update() {
    if (this.#disposed) return;
    const phase = this.runtime.state.phase, changed = phase !== this.#previousPhase;
    if (this.runtime.contextOnly && phase !== "complete") {
      this.#mounted = false; this.#session?.dispose(); this.#session = undefined;
      this.#stage.replaceChildren(); this.#stage.hidden = true;
    }
    this.#display.bindText(this.#status, this.runtime.state.issues.length ? issueText(this.runtime.state.issues[0].code) : phaseText(phase));
    if (changed) {
      if (phase === "setup") {
        const returning = this.#previousPhase === "review"; this.#setup();
        if (returning) queueMicrotask(() => { if (!this.#disposed && this.runtime.state.phase === "setup") this.#controls.querySelector<HTMLElement>("textarea,button")?.focus(); });
      }
      else { this.#referencePicker?.dispose(); this.#referencePicker = undefined;
        if (this.runtime.release.output.output === "video" && this.runtime.preparedPlan?.reference) {
          this.#retainedPreview ??= new VideoReferencePreview(this.runtime.preparedPlan.reference, undefined, this.#display);
          this.#stage.hidden = true; this.#stage.parentElement?.classList.add("experience-video-retained");
        }
        const heading = this.#message("h2", phaseText(phase)); heading.tabIndex = -1;
        this.#controls.replaceChildren(heading, ...(this.#retainedPreview ? [this.#retainedPreview.element] : []), this.#summary()); if (["review", "complete", "uncertain"].includes(phase)) queueMicrotask(() => { if (!this.#disposed && this.runtime.state.phase === phase) heading.focus(); }); }
      this.#actions.replaceChildren();
      if (phase === "setup") this.#actions.append(this.#button("Review", () => void this.#review(), true));
      else if (phase === "review") this.#actions.append(this.#button("Back", () => this.runtime.back()), this.#button("Save to Forma", () => void this.runtime.submit(), true));
      else if (phase === "uncertain") { this.#actions.append(this.#button("Check status", () => void this.runtime.recover())); if (this.runtime.canRetry) this.#actions.append(this.#button("Retry original", () => void this.runtime.submit())); }
      this.#previousPhase = phase;
    }
    if (phase === "setup") {
      if (this.#sceneKnowledgeContext) {
        this.#sceneKnowledgeContext.replaceChildren();
        for (const participant of ["A", "B"] as const) {
          const row = el("div"); row.append(el("dt", sceneCharacterLabel(this.runtime.state.draft.values, participant)), this.#value(`goal${participant}`) ? el("dd", this.#value(`goal${participant}`) as string) : this.#message("dd", "Goal")); this.#sceneKnowledgeContext.append(row);
        }
        for (const [value, control] of this.#choices.get("knowledge") ?? []) {
          if (value === "both") this.#display.bindText(control, "Both");
          else this.#display.bindText(control, "{label}", { label: sceneKnowledgeLabel(this.runtime.state.draft.values, value) });
        }
      }
      for (const [path, error] of this.#errors) { const issue = this.runtime.state.issues.find(item => item.path === path); this.#display.bindText(error, issue ? issueText(issue.code) : ""); this.#fields.get(path)?.setAttribute("aria-invalid", String(Boolean(issue))); }
      for (const [id, choices] of this.#choices) for (const [value, control] of choices) { const selected = this.#value(id), ratio = readExperienceImageRatio(selected); control.setAttribute("aria-pressed", String((ratio ? `${ratio.width}:${ratio.height}` : selected) === value)); control.setAttribute("aria-invalid", String(this.runtime.state.issues.some(issue => issue.path === id))); }
    }
    if (phase !== "complete" && !this.runtime.contextOnly) this.#preview();
    else if (phase === "complete" && !this.#mounted) { this.#mounted = true; void this.#native(); }
  }
  async #native() {
    const plan = this.runtime.committedPlan;
    if (this.runtime.contextOnly) {
      const custody = this.runtime.contextReceipt;
      if (!plan || !custody || this.runtime.state.phase !== "complete") return;
      const heading = this.#controls.querySelector("h2")!, details = el("details", undefined, "experience-saved-details");
      details.append(this.#message("summary", "Saved settings"), this.#summary());
      const link = this.#message("a", "Edit in Forma", "experience-button primary");
      const href = this.#root.ownerDocument.location?.href ?? (typeof location === "undefined" ? undefined : location.href);
      const source = href ? new URL(href) : undefined;
      link.href = withExperienceReportFlag(custody.documentRoute, source ? source.pathname + source.search + source.hash : "");
      this.#controls.replaceChildren(heading, this.#message("p", "Generation unavailable"), details);
      this.#stage.replaceChildren(); this.#stage.hidden = true; this.#actions.replaceChildren(link);
      return;
    }
    const receipt = this.runtime.receipt;
    if (!plan || !receipt) return;
    const video = this.runtime.release.output.output === "video";
    const link = this.#message("a", video ? "Edit in Forma" : "Open in Forma", video && this.#adapter ? "experience-button" : "experience-button primary"); link.href = receipt.documentRoute;
    if (this.runtime.release.output.output === "video") {
      const heading = this.#controls.querySelector("h2")!, details = el("details", undefined, "experience-saved-details");
      details.append(this.#message("summary", "Saved settings"), this.#summary());
      this.#controls.replaceChildren(heading, ...(this.#retainedPreview ? [this.#retainedPreview.element] : []), details, this.#message("p", "No video generated"));
      this.#stage.replaceChildren(); this.#stage.hidden = true; this.#stage.parentElement?.classList.add("experience-video-retained");
      this.#display.bindText(this.#status, ""); this.#actions.append(link);
      if (!this.#adapter) return;
    }
    if (this.runtime.release.output.output === "scene" && !this.#adapter) {
      const heading = this.#controls.querySelector("h2")!, choices = this.#controls.querySelector(".experience-summary")!;
      const details = el("details", undefined, "experience-saved-details");
      details.append(this.#message("summary", "Saved scene details"), choices);
      this.#controls.replaceChildren(heading, this.#message("p", "Generation unavailable"), link, details);
      this.#stage.hidden = true; this.#stage.parentElement!.classList.add("experience-scene-saved");
      return;
    }
    if (this.runtime.release.output.output !== "video") { this.#stage.replaceChildren(this.#message("h2", "Document saved")); this.#actions.append(link); }
    if (!this.#adapter || !["image", "slides", "short_story", "scene", "storyboard", "audio", "video", "model3d"].includes(this.runtime.release.output.output)) { this.#stage.append(this.#message("p", "Generation unavailable")); return; }
    // Video retains its saved reference panel and hidden direction stage. Mount
    // navigation in the visible action area, without starting generation.
    const target = el("div", undefined, "experience-native-host");
    (this.runtime.release.output.output === "video" ? this.#actions : this.#stage).append(target);
    try {
      const session = await this.#adapter.mount(target, Object.freeze({ plan, receipt, settings: experienceOutputSettings(plan) }), this.#abort.signal);
      if (this.#disposed) session.dispose(); else this.#session = session;
    } catch { if (!this.#disposed) target.replaceChildren(this.#message("p", "Generation unavailable")); }
  }
  dispose() { if (this.#disposed) return; this.#disposed = true; this.#unsubscribe(); this.#unsubscribeDisplay(); this.#abort.abort(); this.#referencePicker?.dispose(); this.#retainedPreview?.dispose(); this.#session?.dispose(); this.#root.replaceChildren(); }
}
