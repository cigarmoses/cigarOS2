import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveMasterHubTab} from '../netlify/functions/lib/master-hub-tab.mjs';
const sheet=(sheetId,title,hidden=false)=>({properties:{sheetId,title,hidden}});
test('renaming the approved tab keeps it selected even alongside other tabs',()=>{
 assert.equal(resolveMasterHubTab({sheets:[sheet(19,'JRE'),sheet(1494358869,'hub_12-16')]}),'hub_12-16');
 assert.equal(resolveMasterHubTab({sheets:[sheet(1494358869,'hub_12-17')]}),'hub_12-17');
});
test('refuses a copied, hidden, ambiguous, or unapproved substitute even if its name matches',()=>{
 for(const sheets of [[sheet(19,'hub_12-16')],[sheet(1494358869,'hub_12-16',true)],[sheet(1494358869,'a'),sheet(1494358869,'b')]])assert.throws(()=>resolveMasterHubTab({sheets}),/master-tab/);
});
test('honors an explicit numeric tab approval',()=>{
 assert.equal(resolveMasterHubTab({sheets:[sheet(0,'Approved')]},'0'),'Approved');
 assert.throws(()=>resolveMasterHubTab({sheets:[]},'NaN'),/master-tab/);
});
