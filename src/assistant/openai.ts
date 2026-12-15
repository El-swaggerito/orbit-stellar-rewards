import OpenAI from 'openai';
import type {ChatCompletionMessageParam as WireMessage, ChatCompletionMessageFunctionToolCall} from 'openai/resources/chat/completions';
import type {Block,Message,Model} from './model.js';

export const nearURL='https://cloud-api.near.ai/v1';

function wireMessages(system:string,history:Message[]):WireMessage[]{
  const out:WireMessage[]=[{role:'system',content:system}];
  for(const {role,content} of history){
    if(typeof content==='string'){
      out.push({role,content});
    }else if(role==='assistant'){
      const calls:ChatCompletionMessageFunctionToolCall[]=[];
      const text:string[]=[];
      for(const part of content){
        if(part.type==='text')text.push(part.text);
        if(part.type==='tool_use')calls.push({id:part.id,type:'function',
          function:{name:part.name,arguments:JSON.stringify(part.input)}});
      }
      out.push({role:'assistant',content:text.join('\n')||null,tool_calls:calls});
    }else{
      for(const part of content){
        if(part.type!=='tool_result')throw Error('Unexpected tool history');
        out.push({role:'tool',tool_call_id:part.tool_use_id,content:part.content});
      }
    }
  }
  return out;
}

export function compatible(apiKey:string,baseURL:string,model:string,system:string,
  definitions:{name:string;description:string;input_schema:Record<string,unknown>}[]):Model{
  const url=new URL(baseURL);
  if(url.protocol!=='https:' && !(url.protocol==='http:' && ['127.0.0.1','localhost'].includes(url.hostname)))
    throw Error('Use HTTPS for a remote model provider');
  const client=new OpenAI({apiKey,baseURL,timeout:30000,maxRetries:0,logLevel:'off',
    fetchOptions:{redirect:'error'},organization:null,project:null});
  return async messages=>{
    const response=await client.chat.completions.create({
      model,messages:wireMessages(system,messages),max_tokens:2048,tool_choice:'auto',
      tools:definitions.map(({name,description,input_schema})=>({
        type:'function',function:{name,description,parameters:input_schema}
      }))
    });
    const choice=response.choices[0];
    if(!choice || choice.finish_reason==='length')throw Error('Incomplete model response');
    const blocks:Block[]=[];
    if(choice.message.content)blocks.push({type:'text',text:choice.message.content});
    const calls=choice.message.tool_calls??[];
    if(calls.length>12)throw Error('Too many tool calls');
    for(const call of calls){
      if(call.type!=='function'||!call.id)throw Error('Invalid tool request');
      blocks.push({type:'tool_use',id:call.id,name:call.function.name,input:JSON.parse(call.function.arguments)});
    }
    return blocks;
  };
}
