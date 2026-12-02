import {imageQueueRequest} from '../../worker/ordinary-image-queue-protocol.ts';
type Message={body:{jobId:string};attempts?:number;ack():void;retry(options:{delaySeconds:number}):void};
type Batch={queue?:string;messages:Message[]};
type Env={APP:Fetcher;IMAGE_JOBS:{sendBatch(messages:{body:{jobId:string}}[]):Promise<unknown>};IMAGE_QUEUE_SECRET:string};
class QueueDeliveryError extends Error {
  status: number;
  constructor(status: number){super(`ordinary_image_delivery_${status}`);this.status=status;}
}
async function invoke(env:Env,action:'sweep'|'run'|'dlq',body:Record<string,unknown>){
  const response=await env.APP.fetch(await imageQueueRequest('https://forma.internal',env.IMAGE_QUEUE_SECRET,action,body));
  if(!response.ok)throw new QueueDeliveryError(response.status);
  return response;
}
export default {
  // No public ingress, provider credentials, D1 binding or media binding.
  fetch(){return new Response(null,{status:404});},
  async scheduled(_controller:unknown,env:Env){
    const started=Date.now();
    try{
      const {jobs}=await (await invoke(env,'sweep',{})).json() as {jobs:{jobId:string}[]};
      if(jobs.length)await env.IMAGE_JOBS.sendBatch(jobs.map(body=>({body})));
      console.info(JSON.stringify({event:'ordinary_image_queue.sweep',ok:true,enqueued:jobs.length,durationMs:Date.now()-started}));
    }catch(error){
      console.error(JSON.stringify({event:'ordinary_image_queue.sweep',ok:false,durationMs:Date.now()-started,error:error instanceof Error?error.message:'unknown'}));
      throw error;
    }
  },
  async queue(batch:Batch,env:Env){
    const isDlq=Boolean(batch.queue&&batch.queue.includes('dead'));
    for(const message of batch.messages){
      const started=Date.now();
      const jobId=message.body?.jobId??'';
      const attempt=message.attempts??1;
      if(isDlq){
        try{
          await invoke(env,'dlq',{queueName:batch.queue??'forma-ordinary-images-dead',jobId,attempts:attempt,errorCode:'max_retries_exceeded'});
          console.error(JSON.stringify({event:'ordinary_image_queue.dlq',jobId,attempts:attempt,recorded:true}));
          message.ack();
        }catch(error){
          console.error(JSON.stringify({event:'ordinary_image_queue.dlq',jobId,attempts:attempt,recorded:false,error:error instanceof Error?error.message:'unknown'}));
          message.retry({delaySeconds:300});
        }
        continue;
      }
      try{
        await invoke(env,'run',{jobId});
        console.info(JSON.stringify({event:'ordinary_image_queue.attempt',jobId,attempt,status:200,durationMs:Date.now()-started}));
        message.ack();
      }catch(error){
        const status=error instanceof QueueDeliveryError?error.status:500;
        const messageText=error instanceof Error?error.message:'unknown';
        console.error(JSON.stringify({event:'ordinary_image_queue.attempt',jobId,attempt,status,durationMs:Date.now()-started,error:messageText}));
        // Permanent client/not-found errors should not loop retries.
        if(status===400||status===404){message.ack();}
        else{message.retry({delaySeconds:60});}
      }
    }
  },
};
