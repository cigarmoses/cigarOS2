import {getUser,login,logout,handleAuthCallback,acceptInvite,requestPasswordRecovery,updateUser} from '@netlify/identity';
const $=id=>document.getElementById(id);
const status=msg=>{$('status').textContent=msg};
let invitation=null,pickerReady=null;
function display(user){
 $('signin').hidden=!!user;
 $('connected').hidden=!user;
 $('ownerLabel').textContent=user?'Signed in as '+user.email:'';
}
async function initialize(){
 try{
  const result=await handleAuthCallback();
  if(result?.type==='recovery'){$('login').hidden=true;$('recovery').hidden=false;status('Create a new Owner HUB password.');return}
  if(result?.type==='invite'&&result.token){invitation=result.token;$('login').hidden=true;$('invite').hidden=false;return}
  // OAuth codes are consumed by the server. Remove obsolete URL parameters without touching Identity invite hashes.
  const current=new URL(location.href);for(const name of ["code","state","iss"])current.searchParams.delete(name);if(current.href!==location.href)history.replaceState(null,"",current);
  const account=await getUser();
  display(account);
  const connected=current.searchParams.get('google');
  if(account&&connected==='saved')status('Google access saved. Choose Sync public catalog when ready.');
  if(account&&connected==='session')status('Google connected for this session, but lasting access was not saved.');
  if(connected){current.searchParams.delete('google');history.replaceState(null,'',current);}
 }catch{status('Sign-in could not be verified. Please sign in again.')}
}
$('login').addEventListener('submit',async e=>{
 e.preventDefault();try{await login($('email').value,$('password').value);$('password').value='';display(await getUser());status('Signed in.')}catch{status('Sign-in failed. Check your email and password.')}
});
$('forgot').addEventListener('click',async()=>{
 const email=$('email');if(!email.reportValidity())return;
 $('forgot').disabled=true;
 try{await requestPasswordRecovery(email.value.trim());status('If this email has an Owner HUB account, check its inbox for the reset link.');}
 catch{status('A reset link could not be requested. Wait a minute before trying again.');}
 finally{$('forgot').disabled=false;}
});
$('recovery').addEventListener('submit',async e=>{
 e.preventDefault();const field=$('resetPassword');
 try{await updateUser({password:field.value});field.value='';$('recovery').hidden=true;$('login').hidden=false;display(await getUser());status('Password updated.');}
 catch{status('The password was not saved. Request a new reset link if this one expired.');}
});
$('invite').addEventListener('submit',async e=>{
 e.preventDefault();if(!invitation)return;try{await acceptInvite(invitation,$('newpassword').value);invitation=null;$('newpassword').value='';display(await getUser());status('Invitation accepted.')}catch{status('Invitation could not be accepted.')}
});
$('logout').addEventListener('click',async()=>{try{await logout();display(null);status('Signed out.')}catch{status('Sign-out failed. Please close this tab.')}});
function loadPicker(){
 if(!pickerReady)pickerReady=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src='https://apis.google.com/js/api.js';script.onload=()=>gapi.load('picker',{callback:resolve,onerror:reject,timeout:10000,ontimeout:reject});script.onerror=reject;document.head.append(script)
 });return pickerReady;
}
async function post(endpoint,body={}){
 const res=await fetch('/.netlify/functions/'+endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
 const response=await res.json();if(!res.ok)throw Error(response.error||'Connection unavailable.');return response
}
$('pick').addEventListener('click',async()=>{
 $('pick').disabled=true;
 try{
 const config=await post('google-hub-picker-config');
 await loadPicker();
 const view=new google.picker.DocsView(google.picker.ViewId.SPREADSHEETS).setMode(google.picker.DocsViewMode.LIST);
 const picker=new google.picker.PickerBuilder().addView(view).setOAuthToken(config.accessToken).setDeveloperKey(config.developerKey).setAppId(config.appId).setOrigin(location.origin).setCallback(async data=>{
  if(data[google.picker.Response.ACTION]===google.picker.Action.CANCEL){$('pick').disabled=false;status('Selection cancelled.');return}
  if(data[google.picker.Response.ACTION]!==google.picker.Action.PICKED)return;
  try{const docs=data[google.picker.Response.DOCUMENTS];if(!Array.isArray(docs)||docs.length!==1)throw Error('Select one workbook only.');const selected=await post('google-hub-select',{fileId:docs[0][google.picker.Document.ID]});$('qa').disabled=selected.mode!=='qa';status(selected.mode==='master'?'Master HUB access verified. No data was changed.':'Approved test workbook verified. No data was changed.')}catch(e){status(e.message||'The selected workbook could not be verified.')}finally{$('pick').disabled=false}
 }).build();
 picker.setVisible(true);
 }catch(e){$('pick').disabled=false;status(e.message||'Google Picker is unavailable.')}
});
$('qa').addEventListener('click',async()=>{
 $('qa').disabled=true;
 try{
  const key='demo-test-001';
  const current=await post('owner-hub-write',{action:'read',key});
  const original=current.manufacturerBoxUPC;
  if(original!=='000000000000'&&original!=='000000000017')throw Error('The fictional test barcode does not match the expected values. Nothing was changed.');
  const expected=original==='000000000000'?'000000000017':'000000000000';
  const result=await post('owner-hub-write',{key,previousUPC:original,manufacturerBoxUPC:expected});
  if(result.manufacturerBoxUPC!==expected)throw Error('Save was not verified.');
  const verified=await post('owner-hub-write',{action:'read',key});
  if(verified.manufacturerBoxUPC!==expected)throw Error('The test barcode was not read back correctly.');
  status('Test save verified in the private Google workbook. No live HUB data was affected.');
 }catch(e){status(e.message||'The test could not be completed.')}finally{$('qa').disabled=false}
});
$('sync').addEventListener('click',async()=>{
 if(!confirm('Publish public cigar names, specifications, artwork, MSRP and rankings? Costs, inventory, notes and barcodes remain private.'))return;
 $('sync').disabled=true;status('Updating the public catalog…');
 try{const result=await post('owner-catalog-sync',{confirmPublicFields:true});status('Public catalog verified: '+result.rows.toLocaleString()+' records. Master data was not changed.')}catch(e){status(e.message||'Catalog sync could not be verified.')}finally{$('sync').disabled=false}
});
initialize();
