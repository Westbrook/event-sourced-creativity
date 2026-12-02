# Audio Adapters (`worker/audio-adapters`)

## Overview
Pure provider request serialization layer mapping approved Fal-hosted audio models (Lyria 3 Pro, Stable Audio 3 Medium, Gemini 3.1 Flash TTS, Seed Audio 1.0, and four Sonilo v1.1 text/video music and SFX endpoints) from `AudioProviderAdapterInput` into contract-validated provider payloads using shared contracts and validators from `src/model/audio.ts` and `src/model/audio-provider-contracts.ts`.

## Interface
- `[types.ts:AudioProviderAdapterInput]`: Input contract `{ prompt: string; profile: AudioRequestProfile; imageUrl?: string; videoUrl?: string; spokenScript?: string; voiceDirection?: string; videoDurationSeconds?: number }`.
- `[types.ts:AudioProviderInputError]`: Re-exported error class from `src/model/audio-provider-contracts.ts` (`code`, `field`).
- `[index.ts:serializeAudioRequest]`: Dispatcher `serializeAudioRequest(model: string, input: AudioProviderAdapterInput): Record<string, unknown>` resolving the model via `audioAdapterContractForModel` and routing by `contract.adapterId` across `fal-lyria-music`, `fal-stable-audio-music`, `fal-gemini-speech`, `fal-seed-mixed-audio`, and Sonilo defaults.
- `[gemini-tts.ts:prepareGeminiSpeechScript]`: Script normalizer returning `{ prompt, speakers: [{ speaker_id, voice }] }` for multi-speaker scripts or `{ prompt, voice: "Kore" }` for single-speaker scripts.
- `[gemini-tts.ts:serializeGeminiSpeechRequest]`: Serializer producing validated payloads for `fal-ai/gemini-3.1-flash-tts` (`{ prompt, voice | speakers, output_format: "mp3", style_instructions? }`).
- `[lyria.ts:serializeLyriaAudioRequest]`: Serializer producing validated payloads for `fal-ai/lyria3/pro` (`{ prompt, image_url? }`).
- `[seed-audio.ts:serializeSeedAudioRequest]`: Serializer producing validated payloads for `bytedance/seed-audio-1.0` (`{ prompt, output_format: "mp3" }`).
- `[sonilo.ts:serializeSoniloAudioRequest]`: Serializer dispatching across `SONILO_MUSIC_ADAPTER_CONTRACT` (`sonilo/v1.1/text-to-music`), `SONILO_SOUND_EFFECTS_ADAPTER_CONTRACT` (`sonilo/v1.1/text-to-sound-effects`), `SONILO_VIDEO_MUSIC_ADAPTER_CONTRACT` (`sonilo/v1.1/video-to-music`), and `SONILO_VIDEO_SOUND_EFFECTS_ADAPTER_CONTRACT` (`sonilo/v1.1/video-to-video-sound-effects`).
- `[stable-audio.ts:serializeStableAudioRequest]`: Serializer producing validated payloads for `fal-ai/stable-audio-3/medium/text-to-audio` (`{ prompt, duration, output_format: "mp3", enable_safety_checker: true, negative_prompt? }`).

## Invariants
- `[index.ts:serializeAudioRequest]`: Unapproved models (where `audioAdapterContractForModel` returns `undefined`) throw `AudioProviderInputError("audio_provider_model_unsupported")`; every adapter branch validates its assembled payload through `validateAudioProviderParameters` before returning.
- `[gemini-tts.ts:prepareGeminiSpeechScript]`: Resolves script text as `spokenScript ?? profile.transcript ?? ""`; rejects non-strings with `audio_spoken_script_invalid` and empty trimmed text with `audio_spoken_script_required`.
- `[gemini-tts.ts:prepareGeminiSpeechScript]`: `profile.speakerCount` defaults to `1`, must be a positive safe integer (`audio_speaker_count_invalid`), and must not exceed `GEMINI_SPEECH_INPUT_POLICY.maxSpeakers` (`2`, else `audio_speaker_count_unsupported`). When `speakerCount > 1`, line-start labels matching `/^\s*([\p{L}][\p{L}\p{N}_ -]{0,31})\s*[:：]/gmu` must yield exactly `speakerCount` unique speakers (`audio_speaker_script_invalid`), rewritten to `Speaker1`/`Speaker2` with fixed preset voices `Charon` and `Kore`; single-speaker scripts always use voice `"Kore"`.
- `[gemini-tts.ts:serializeGeminiSpeechRequest]`: Ignores `input.prompt` so only authored spoken words enter the payload `prompt`; hardcodes `output_format: "mp3"` and includes `style_instructions` only when `input.voiceDirection !== undefined`.
- `[lyria.ts:serializeLyriaAudioRequest]`: Emits only `prompt` and optional `image_url` (omitted when `imageUrl` is falsy).
- `[seed-audio.ts:serializeSeedAudioRequest]`: Emits only `prompt` and `output_format: "mp3"`, never enabling cloned-voice or recording-reference parameters.
- `[sonilo.ts:serializeSoniloAudioRequest]`: Rejects models outside the four `SONILO_*_ADAPTER_CONTRACT` models with `audio_provider_model_unsupported`. Both video endpoints require a truthy `videoUrl` (`audio_video_reference_required`); `video-to-music` forwards `duration` only when `profile.durationSeconds !== undefined` (validated with `{ videoDurationSeconds }`); `video-to-video-sound-effects` never sends `duration`. Music endpoints hardcode `num_samples: 1`; SFX endpoints hardcode `audio_format: "mp3"`; text endpoints default `duration` from `AUDIO_PROVIDER_INPUT_CONTRACTS[model].parameters.duration.default` (`90`s / `8`s).
- `[stable-audio.ts:serializeStableAudioRequest]`: Hardcodes `output_format: "mp3"` and `enable_safety_checker: true`; defaults `duration` from `AUDIO_PROVIDER_INPUT_CONTRACTS[model].parameters.duration.default` (`30`s); attaches `negative_prompt: "singing, vocals, spoken dialogue"` if and only if `profile.requireInstrumental` is truthy.

## Side Effects
- None

## Verification
- Run: `pnpm test`
