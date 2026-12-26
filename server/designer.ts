import type { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { MAX_TITLE, VALID_NAME } from '../shared/api.ts'
import { isGame } from '../shared/catalog.ts'
import { layouts, validLayout } from '../shared/layout.ts'
import { fail } from './requests.ts'

const meanings = {
  stack:'Speeds from slow to fast. Setting is the floor target.',
  reef:'Creature colors on a 7 by 6 grid. Setting is the move budget.',
  beat:'Pads D F J K are 0 to 3, 4 is a rest. Setting is ticks between beats.',
  nova:'Crystal lane from left to right. Setting is meteors per wall.',
  hoops:'Horizontal basket position. Setting is rim movement.',
}

export function designer(api:Router) {
  const key=process.env.BLOCKTOK_OPENAI_KEY
  const model=process.env.BLOCKTOK_OPENAI_MODEL
  api.get('/designer',(req,res)=>res.json({enabled:!!(key && model && req.player)}))
  api.post('/designer',rateLimit({windowMs:3600000,limit:5,message:{error:'Design limit reached. Try again in an hour.'}}),async(req,res)=>{
    if (!req.player || !key || !model) return fail(res,'AI design is unavailable.',403)
    const {game,prompt}=req.body??{}
    if(!isGame(game)||typeof prompt!=='string'||!prompt.trim()||prompt.length>300) return fail(res,'Describe a layout in 1–300 characters.')
    const {steps,settings,choices}=layouts[game]
    try {
      const response=await fetch('https://api.openai.com/v1/responses',{
        method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},signal:AbortSignal.timeout(25000),
        body:JSON.stringify({model,store:false,max_output_tokens:1000,
          instructions:`Design an original ${game} level. ${meanings[game]} Use exactly ${steps} integers from 0 to ${choices-1}. Title must start with a letter, use English letters, spaces or digits only, up to ${MAX_TITLE} characters.`,
          input:prompt,text:{format:{type:'json_schema',name:'level',strict:true,schema:{type:'object',additionalProperties:false,
            required:['title','pattern','setting'],properties:{title:{type:'string'},pattern:{type:'array',items:{type:'integer'}},
              setting:{type:'integer',enum:settings}}}}}})
      })
      if(!response.ok) return fail(res,'The design service is unavailable.',503)
      const result=await response.json() as {output:{content?:{type:string;text:string}[]}[]}
      const text=result.output.flatMap(item=>item.content??[]).find(part=>part.type==='output_text')?.text
      const {title,pattern,setting}=JSON.parse(text??'{}')
      if(typeof title!=='string'||title.length>MAX_TITLE||!VALID_NAME.test(title)||!validLayout(game,{pattern,setting}))
        return fail(res,'That draft did not fit this game. Try a simpler description.',422)
      res.json({game,title,layout:{pattern,setting}})
    } catch {return fail(res,'Could not generate a layout. Your draft is unchanged.',503)}
  })
}
