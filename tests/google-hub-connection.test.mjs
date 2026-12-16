import test from 'node:test';
import assert from 'node:assert/strict';
import {saveHubConnection,getHubAccess} from '../netlify/functions/lib/google-hub-connection.mjs';
import {FILE_SCOPE} from '../netlify/functions/lib/google-hub-oauth.mjs';
const owner={id:'owner-test',email:'owner@example.test'}, config={id:'test-client',secret:'not-a-real-secret'};
const target='approved-workbook',t=1800000000000;
const fixture=async()=>{
 const values=new Map();
 const store={get:async key=>values.get(key)||null,set:async (k,v)=>values.set(k,v)};
 assert.equal(await saveHubConnection(store,config,owner,target,'google-test','dummy-refresh',t),true);
 return {store,values};
};
test('refresh credential is encrypted and reused after the browser session has expired',async()=>{
 const {store,values}=await fixture();
 assert.equal([...values.values()][0].includes('dummy-refresh'),false);
 const resp=await getHubAccess(store,config,owner,target,{now:t+7200000,request:async (url,p)=>{
  assert.equal(url,'https://oauth2.googleapis.com/token');
  assert.equal(p.body.get('grant_type'),'refresh_token');
  assert.equal(p.body.get('refresh_token'),'dummy-refresh');
  return Response.json({access_token:'dummy-access',scope:FILE_SCOPE});
 }});
 assert.equal(resp,'dummy-access');
});
test('wrong owner, wrong email, wrong workbook and expired grants are rejected before Google',async()=>{
 const {store}=await fixture();
 for(const [o,w,now] of [[{...owner,id:'else'},target,t],[{...owner,email:'different@example.test'},target,t],[owner,'different-workbook',t],[owner,target,t+181*86400000]]){
  assert.equal(await getHubAccess(store,config,o,w,{now,request:async()=>{throw Error('unexpected provider request');}}),null);
 }
});
test('revoked grant requests reconnection; temporary failure and broader scopes are not accepted',async()=>{
 const {store}=await fixture();
 const get=(payload,status)=>getHubAccess(store,config,owner,target,{now:t,request:async()=>Response.json(payload,{status})});
 assert.equal(await get({error:'invalid_grant'},400),null);
 await assert.rejects(get({error:'temporarily_unavailable'},503),/renewal failed/);
 await assert.rejects(get({access_token:'dummy',scope:FILE_SCOPE+' https://www.googleapis.com/auth/drive'},200),/scope/);
 assert.equal(await get({access_token:'same-grant'},200),'same-grant');
});
