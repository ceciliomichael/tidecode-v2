import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { ChatStore } from '../electron/chat/chatStore.ts'

const request = (id, threadId = 'thread-1', projectId = 'project-1') => ({ id,threadId,projectId,title:'Fixture chat',profileId:'account-1',model:'gpt-6.1-sol',text:'Hello' })

test('branch atomically copies only the completed prefix, preserving mentions and independent identities', async () => {
  const home = await mkdtemp(path.join(tmpdir(),'tidecode-branch-'))
  let store = new ChatStore(home)
  try {
    const draft={text:'@main.ts',mentions:[{start:0,end:8,label:'@main.ts',path:'src/main.ts',kind:'file'}]}
    await store.begin({...request('source-1'),text:'@src/main.ts',draft},undefined,'@C:\\fixture\\src\\main.ts')
    await store.checkpoint('source-1','First reply','Summary',2,1,{id:'source-1',type:'completed',usage:{inputTokens:4,outputTokens:6}})
    await store.begin({...request('source-2'),text:'Second question'})
    await store.checkpoint('source-2','Second reply','',3,null,{id:'source-2',type:'completed'})
    await store.begin({...request('source-3'),text:'Running question'})
    const before=await store.read('thread-1')
    await assert.rejects(store.branch('thread-1','source-3'),/completed/)
    await assert.rejects(store.branch('other','source-1'),/completed/)
    const branch=await store.branch('thread-1','source-1')
    assert.equal(branch.title,'Branch · Fixture chat'); assert.equal(branch.projectId,'project-1'); assert.equal(branch.providerProfileId,'account-1'); assert.equal(branch.pinned,false); assert.equal(branch.archived,false)
    const copied=await store.read(branch.id)
    assert.equal(copied.length,2); assert.deepEqual(copied[0].draft,draft)
    assert.notEqual(copied[0].turnId,before[0].turnId); assert.equal(copied[0].turnId,copied[1].live.id)
    assert.deepEqual({...copied[0],turnId:before[0].turnId},before[0]); assert.deepEqual({...copied[1],live:{...copied[1].live,id:before[1].live.id}},before[1])
    assert.deepEqual(await store.read('thread-1'),before)
    const context=await store.begin({...request('branch-next',branch.id),text:'Continue branch'})
    assert.deepEqual(context,[{role:'user',content:'@C:\\fixture\\src\\main.ts'},{role:'assistant',content:'First reply'},{role:'user',content:'Continue branch'}])
    await store.checkpoint('branch-next','Branch reply','',4,null,{id:'branch-next',type:'completed'})
    assert.deepEqual(await store.read('thread-1'),before)
    await store.close(); store=new ChatStore(home)
    assert.equal((await store.read(branch.id)).at(-1).text,'Branch reply')
    assert.equal((await store.read('thread-1')).at(-1).live.id,'source-3')
  } finally { await store.close(); await rm(home,{recursive:true,force:true}) }
})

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

test('schema v1 upgrades without guessing old mentions; v2 restores exact selected ranges', async () => {
  const home = await mkdtemp(path.join(tmpdir(),'tidecode-history-migration-'))
  const directory = path.join(home,'.tidecode','v2')
  await mkdir(directory,{recursive:true})
  const db = new DatabaseSync(path.join(directory,'chats.sqlite'))
  db.exec(`CREATE TABLE threads(id TEXT PRIMARY KEY,title TEXT NOT NULL,project_id TEXT NOT NULL,profile_id TEXT NOT NULL,updated_at INTEGER NOT NULL,pinned INTEGER NOT NULL DEFAULT 0,archived INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE turns(seq INTEGER PRIMARY KEY,run_id TEXT UNIQUE NOT NULL,thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,user_text TEXT NOT NULL,assistant_text TEXT NOT NULL DEFAULT '',reasoning TEXT NOT NULL DEFAULT '',model TEXT NOT NULL,status TEXT NOT NULL,owner_pid INTEGER NOT NULL,started_at INTEGER NOT NULL,thinking_at INTEGER,text_at INTEGER,finished_at INTEGER,error TEXT,input_tokens INTEGER,output_tokens INTEGER);
    INSERT INTO threads(id,title,project_id,profile_id,updated_at) VALUES('thread-1','Old','project-1','account-1',1);
    INSERT INTO turns(run_id,thread_id,user_text,assistant_text,model,status,owner_pid,started_at) VALUES('old','thread-1','Old @src/main.ts','Old reply','gpt-6.1-sol','completed',0,1);
    PRAGMA user_version=1;`)
  db.close()
  let store = new ChatStore(home)
  try {
    const old = (await store.read('thread-1'))[0]
    assert.equal(old.turnId,'old'); assert.equal(old.text,'Old @src/main.ts'); assert.equal(old.draft,undefined)
    const draft = {text:'😀 @main.ts @main.ts @lib ',mentions:[{start:3,end:11,label:'@main.ts',path:'src/main.ts',kind:'file'},{start:21,end:25,label:'@lib',path:'packages/lib',kind:'directory'}]}
    // Correct offsets derive from actual UTF-16 indices, rather than unicode codepoint counts.
    draft.mentions[1].start = draft.text.indexOf('@lib'); draft.mentions[1].end = draft.mentions[1].start + 4
    const text = '😀 @src/main.ts @main.ts @packages/lib'
    const before = await store.read('thread-1')
    for (const bad of [{...draft,mentions:[{...draft.mentions[0],path:'../main.ts'}]},{...draft,mentions:[{...draft.mentions[0],start:0}]},{...draft,mentions:[...draft.mentions,...draft.mentions]}]) {
      await assert.rejects(store.begin({...request('bad'),text,draft:bad}), /Invalid chat draft/)
    }
    assert.deepEqual(await store.read('thread-1'),before)
    const absoluteText = '😀 @C:\\fixture\\Old Root\\src\\main.ts @main.ts @C:\\fixture\\Old Root\\packages\\lib'
    assert.deepEqual((await store.begin({...request('bound'),text,draft},undefined,absoluteText)).at(-1),{role:'user',content:absoluteText})
    await store.checkpoint('bound','Reply','',1,null,{id:'bound',type:'completed'})
    await store.close(); store = new ChatStore(home)
    const messages = await store.read('thread-1')
    assert.deepEqual(messages[0],old); assert.deepEqual(messages[2].draft,draft); assert.equal(messages[2].text,absoluteText)
    const moved = '😀 @D:\\New Root\\src\\main.ts @main.ts @D:\\New Root\\packages\\lib'
    const history = await store.begin({...request('moved'),text,draft},undefined,moved)
    assert.deepEqual(history.filter(message=>message.role==='user').map(message=>message.content),['Old @src/main.ts',absoluteText,moved])
    const reopened = await store.read('thread-1')
    assert.equal(reopened[2].text, absoluteText); assert.deepEqual(reopened[2].draft,draft)
  } finally { await store.close(); await rm(home,{recursive:true,force:true}) }
})

test('confirmed replacement is guarded and atomic; stale, archived, running and invalid input preserve history', async () => {
  const home = await mkdtemp(path.join(tmpdir(),'tidecode-history-edit-')); const store = new ChatStore(home)
  try {
    for (const id of ['one','two','three']) {
      await store.begin({...request(id),text:id}); await store.checkpoint(id,id+' reply','',1,null,{id,type:'completed'})
    }
    const before = await store.read('thread-1')
    const edit = {...request('replacement'),text:'Edited',replace:{turnId:'two',expectedTailId:'three'}}
    await assert.rejects(store.begin({...edit,replace:{...edit.replace,expectedTailId:'two'}}),/Conversation changed/)
    await assert.rejects(store.begin({...edit,replace:{...edit.replace,turnId:'missing'}}),/Conversation changed/)
    await assert.rejects(store.begin({...edit,id:'three'}),/Invalid replacement/)
    await assert.rejects(store.begin({...edit,text:'x'.repeat(2_000_000)}),/too large/)
    await store.update('thread-1',{archived:true}); await assert.rejects(store.begin(edit),/archived/); await store.update('thread-1',{archived:false})
    assert.deepEqual(await store.read('thread-1'),before)
    await store.begin({...request('other','other-thread'),text:'Other account'}); await store.checkpoint('other','','',null,null,{id:'other',type:'completed'})
    // Reusing any existing run identity must fail before truncation.
    await assert.rejects(store.begin({...edit,id:'other'}),/Invalid replacement/)
    await assert.rejects(store.begin(edit,AbortSignal.abort()),/abort/i)
    // Force an actual insert failure after deletion: all removed turns roll back.
    const fixtureDb = new DatabaseSync(path.join(home,'.tidecode','v2','chats.sqlite'))
    try {
      fixtureDb.exec("CREATE TRIGGER fail_edit BEFORE INSERT ON turns WHEN NEW.run_id='forced-failure' BEGIN SELECT RAISE(ABORT,'forced insert failure'); END;")
      await assert.rejects(store.begin({...edit,id:'forced-failure'}),/forced insert failure/)
    } finally { fixtureDb.close() }
    assert.deepEqual(await store.read('thread-1'),before)
    assert.deepEqual(await store.begin(edit),[{role:'user',content:'one'},{role:'assistant',content:'one reply'},{role:'user',content:'Edited'}])
    assert.deepEqual((await store.read('thread-1')).map(message=>message.text),['one','one reply','Edited',''])
    await assert.rejects(store.begin({...edit,id:'again',replace:{turnId:'one',expectedTailId:'replacement'}}),/inactive/)
    assert.deepEqual(await store.checkpoint('replacement','','Thinking',null,1,{id:'replacement',type:'cancelled'},true),{removed:false,threadRemoved:false})
    assert.equal((await store.read('thread-1')).at(-1).live.status,'cancelled')
  } finally { await store.close(); await rm(home,{recursive:true,force:true}) }
})

test('explicit early stop withdraws only the new unanswered tail even with reasoning; partial and implicit cancellations stay saved', async () => {
  const home = await mkdtemp(path.join(tmpdir(),'tidecode-history-withdraw-')); const store = new ChatStore(home)
  try {
    await store.begin(request('first'))
    await store.checkpoint('first','','Thinking but unanswered',null,1)
    assert.deepEqual(await store.checkpoint('first','','Thinking but unanswered',null,1,{id:'first',type:'cancelled'},true),{removed:true,threadRemoved:true})
    assert.equal((await store.list()).length,0)
    await store.begin(request('saved')); await store.checkpoint('saved','Answer','',1,null,{id:'saved',type:'completed'})
    const saved = await store.read('thread-1')
    const updatedAt = (await store.list())[0].updatedAt
    await store.begin(request('pending'))
    assert.deepEqual(await store.checkpoint('pending','','A summary',null,1,{id:'pending',type:'cancelled'},true),{removed:true,threadRemoved:false})
    assert.deepEqual(await store.read('thread-1'),saved); assert.equal((await store.list())[0].updatedAt,updatedAt)
    await store.begin(request('partial')); await store.checkpoint('partial','Part','',1,null)
    assert.deepEqual(await store.checkpoint('partial','','',null,null,{id:'partial',type:'cancelled'},true),{removed:false,threadRemoved:false})
    assert.equal((await store.read('thread-1')).at(-1).text,'Part')
    await store.begin(request('implicit')); assert.deepEqual(await store.checkpoint('implicit','','',null,null,{id:'implicit',type:'cancelled'}),{removed:false,threadRemoved:false})
    await assert.rejects(store.checkpoint('saved','','',null,null,{id:'saved',type:'cancelled'},true),/no longer exists/)
    assert.equal((await store.read('thread-1')).length,6)
  } finally { await store.close(); await rm(home,{recursive:true,force:true}) }
})

test('provider transfer is explicit, atomic and preserves conversation history', async () => {
  const home = await mkdtemp(path.join(tmpdir(),'tidecode-transfer-'))
  const store = new ChatStore(home)
  try {
    await store.begin(request('original'))
    await store.checkpoint('original','First answer','',1,null,{id:'original',type:'completed'})
    const next = {...request('next'),profileId:'account-2',text:'Continue'}
    await assert.rejects(store.begin(next),/Confirm switching/)
    await assert.rejects(store.begin({...next,switchFromProfileId:'stale'}),/provider changed/)
    assert.equal((await store.list())[0].providerProfileId,'account-1')
    assert.equal((await store.read('thread-1')).length,2)
    const messages = await store.begin({...next,switchFromProfileId:'account-1'})
    assert.deepEqual(messages,[{role:'user',content:'Hello'},{role:'assistant',content:'First answer'},{role:'user',content:'Continue'}])
    await store.checkpoint('next','Second answer','',2,null,{id:'next',type:'completed'})
    assert.equal((await store.list())[0].providerProfileId,'account-2')
    await store.begin({...request('another'),profileId:'account-2'})
    assert.equal((await store.read('thread-1')).length,6)
  } finally { await store.close(); await rm(home,{recursive:true,force:true}) }
})
