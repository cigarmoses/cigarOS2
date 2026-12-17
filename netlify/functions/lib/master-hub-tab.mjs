// Stable tab identity for the owner-approved catalog inside the configured
// workbook. A title can change, but a copied/replaced tab must be reapproved.
const approvedCatalogTabId=1494358869;
export function resolveMasterHubTab(spreadsheet,configuredId){
 const id=configuredId===undefined||configuredId===''?approvedCatalogTabId:Number(configuredId);
 if(!Number.isSafeInteger(id)||id<0)throw Error('master-tab');
 const tabs=(spreadsheet?.sheets||[]).map(item=>item?.properties);
 const matches=tabs.filter(tab=>tab?.sheetId===id&&!tab.hidden&&typeof tab.title==='string'&&tab.title.trim());
 if(matches.length!==1)throw Error('master-tab');
 return matches[0].title;
}
