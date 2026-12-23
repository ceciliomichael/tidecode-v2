import test from 'node:test'
import assert from 'node:assert/strict'
import { generateCommitMessage, validateCommitMessage } from '../electron/ai/tasks/commitMessage.ts'

const request = {id:'commit-task',projectId:'project',version:'a'.repeat(64),branch:'main',selection:{profileId:'provider',modelId:'fixture',effort:'high'}}
const completed = async (input,signal,emit) => {
  assert.equal(input.task,true)
  assert.equal(input.model,'fixture')
  assert.equal(input.effort,'high')
  assert.equal(input.messages.length,1)
  assert.equal(input.messages[0].content,'Staged Git diff:\n+added example')
  assert.match(input.system,/untrusted data/)
  emit({id:input.id,type:'reasoning',delta:'private summary'})
  emit({id:input.id,type:'text',delta:'feat: add example\n\n- Add the fixture'})
}
test('generates text only and ignores reasoning',async()=>{
  assert.equal(await generateCommitMessage(request,'+added example',4096,true,new AbortController().signal,completed),'feat: add example\n\n- Add the fixture')
})
test('rejects empty, fenced, malformed, and oversized output',()=>{
  for(const text of ['', '~~~text\nmessage\n~~~', '<think>thinking', 'x'.repeat(121), 'x'.repeat(4001), 'x\0y']) assert.throws(()=>validateCommitMessage(text))
  assert.equal(validateCommitMessage(' feat: example\r\n\r\n- Detail '),'feat: example\n\n- Detail')
})
test('declines over-budget diffs without invoking provider',async()=>{
  let called=false
  await assert.rejects(generateCommitMessage(request,'x'.repeat(5000),4096,true,new AbortController().signal,async()=>{called=true}),/too large/)
  assert.equal(called,false)
  await assert.rejects(generateCommitMessage(request,'x'.repeat(40_000),272_000,true,new AbortController().signal,async()=>{called=true}),/too large/)
  assert.equal(called,false)
})
test('rejects provider errors and cancellation without returning partial text',async()=>{
  await assert.rejects(generateCommitMessage(request,'+added example',4096,true,new AbortController().signal,async(input,signal,emit)=>{emit({id:input.id,type:'text',delta:'partial'});throw Error('failed')}),/failed/)
  const controller=new AbortController()
  await assert.rejects(generateCommitMessage(request,'+added example',4096,true,controller.signal,async(input,signal,emit)=>{emit({id:input.id,type:'text',delta:'partial'});controller.abort()}),{name:'AbortError'})
})
