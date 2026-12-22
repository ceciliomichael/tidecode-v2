import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { ChatStore } from '../electron/chat/chatStore.ts'

const request = (id, threadId = 'thread-1', projectId = 'project-1') => ({ id,threadId,projectId,title:'Fixture chat',profileId:'account-1',model:'gpt-6.1-sol',text:'Hello' })

test('chat history durably saves messages and metadata, isolates projects, and deletes only archived inactive threads', async () => {
  const home = await mkdtemp(path.join(tmpdir(),'tidecode-history-'))
  let store = new ChatStore(home)
  try {
    assert.deepEqual(await store.begin(request('run-1')),[{role:'user',content:'Hello'}])
    await assert.rejects(store.begin(request('run-duplicate')), /UNIQUE/i)
    await store.checkpoint('run-1','Partial','Thinking',10,9)
    assert.equal((await store.read('thread-1'))[1].text,'Partial')
    await store.checkpoint('run-1','Finished','Thinking',10,9,{ id:'run-1',type:'completed',usage:{inputTokens:2,outputTokens:3} })
    await store.update('thread-1',{ title:'Renamed' }); await store.update('thread-1',{ pinned:true })
    await store.close(); store = new ChatStore(home)
    const metadata = await store.list()
    assert.equal(metadata[0].title,'Renamed'); assert.equal(metadata[0].pinned,true); assert.ok(!('messages' in metadata[0]))
    assert.deepEqual((await store.read('thread-1'))[1].live.usage,{inputTokens:2,outputTokens:3})
    await assert.rejects(store.begin(request('wrong-project','thread-1','project-2')), /another account or project/)
    await assert.rejects(store.deleteArchived('thread-1'), /Only inactive archived/)
    await store.update('thread-1',{ archived:true }); assert.equal((await store.list())[0].archived,true); assert.equal((await store.list())[0].pinned,false)
    await store.close(); store = new ChatStore(home)
    assert.equal((await store.list())[0].archived,true)
    await store.update('thread-1',{ archived:false })
    assert.deepEqual(await store.begin({...request('run-2'),text:'Continue'}),[{role:'user',content:'Hello'},{role:'assistant',content:'Finished'},{role:'user',content:'Continue'}])
    await store.update('thread-1',{ archived:true }); await assert.rejects(store.deleteArchived('thread-1'))
    await store.checkpoint('run-2','Stopped','',12,null,{id:'run-2',type:'cancelled'})
    await store.deleteArchived('thread-1'); await store.close(); store = new ChatStore(home)
    assert.deepEqual(await store.list(),[]); await assert.rejects(store.read('thread-1'), /not found/)
  } finally { await store.close(); await rm(home,{recursive:true,force:true}) }
})

test('a process exit without a clean shutdown preserves the latest checkpoint and recovers the interrupted run', async () => {
  const home = await mkdtemp(path.join(tmpdir(),'tidecode-crash-'))
  const module = new URL('../electron/chat/chatStore.ts',import.meta.url).href
  const child = spawnSync(process.execPath,['--input-type=module','-e',`import {ChatStore} from ${JSON.stringify(module)}; const store = new ChatStore(${JSON.stringify(home)}); await store.begin(${JSON.stringify(request('abrupt'))}); await store.checkpoint('abrupt','Checkpointed','Summary',10,9); process.exit(0)`],{encoding:'utf8'})
  assert.equal(child.status,0,child.stderr)
  const store = new ChatStore(home)
  try {
    const messages = await store.read('thread-1'); assert.equal(messages[0].text,'Hello'); assert.equal(messages[1].text,'Checkpointed'); assert.equal(messages[1].live.status,'cancelled')
    assert.deepEqual(await store.begin({...request('next'),text:'Next'}),[{role:'user',content:'Hello'},{role:'user',content:'Next'}])
    await store.checkpoint('next','','',null,null,{id:'next',type:'cancelled'})
  } finally { await store.close(); await rm(home,{recursive:true,force:true}) }
})
