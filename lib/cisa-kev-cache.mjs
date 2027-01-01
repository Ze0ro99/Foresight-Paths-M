import {CISA_KEV_SELECTION_VERSION,selectCisaKevSubset,sortCisaKevForDisplay} from './cisa-kev.mjs';
const CVE_PATTERN=/^CVE-[0-9]{4}-[0-9]{4,19}$/;
const DATE_PATTERN=/^\d{4}-\d{2}-\d{2}$/;
export function toCisaKevCacheRows(catalog,observedAt,sourceUrl){
 if(!catalog||!Array.isArray(catalog.vulnerabilities))return [];
 return catalog.vulnerabilities.map((item)=>({
  cve_id:item.cveID,vendor_project:item.vendorProject,product:item.product,vulnerability_name:item.vulnerabilityName,
  date_added:item.dateAdded,short_description:item.shortDescription,required_action:item.requiredAction,due_date:item.dueDate,
  known_ransomware_campaign_use:item.knownRansomwareCampaignUse,forensic_triage:item.forensicTriage,cwes:item.cwes,
  catalog_version:catalog.catalogVersion,catalog_date_released:catalog.dateReleased,source_url:sourceUrl,observed_at:observedAt,
 }));
}
export function fromCisaKevCacheRows(rows,limit=50,nowMs=Date.now()){
 if(!Array.isArray(rows))return [];
 const safeLimit=Number.isInteger(limit)?Math.max(1,Math.min(100,limit)):50,unique=new Map();
 for(const row of rows){
  if(!row||typeof row!=='object')continue;
  const cveID=typeof row.cve_id==='string'?row.cve_id.toUpperCase():'';
  const dateAdded=typeof row.date_added==='string'?row.date_added:'',dueDate=typeof row.due_date==='string'?row.due_date:'';
  const dateReleased=typeof row.catalog_date_released==='string'?row.catalog_date_released:'';
  if(!CVE_PATTERN.test(cveID)||!DATE_PATTERN.test(dateAdded)||!DATE_PATTERN.test(dueDate)||!Number.isFinite(Date.parse(dateReleased))||!Number.isFinite(Date.parse(String(row.observed_at||'')))||typeof row.source_url!=='string'||!row.source_url.startsWith('https://'))continue;
  if(['vendor_project','product','vulnerability_name','short_description','required_action'].some((key)=>typeof row[key]!=='string'||!row[key].trim()))continue;
  const ransomware=row.known_ransomware_campaign_use==='Known'||row.known_ransomware_campaign_use==='Unknown'?row.known_ransomware_campaign_use:null;
  const forensic=row.forensic_triage==='Yes'||row.forensic_triage==='No'?row.forensic_triage:null;
  const cwes=Array.isArray(row.cwes)?row.cwes.filter((value)=>typeof value==='string'&&/^CWE-[0-9]+$/.test(value)).slice(0,20):[];
  unique.set(cveID,{cveID,vendorProject:row.vendor_project,product:row.product,vulnerabilityName:row.vulnerability_name,dateAdded,shortDescription:row.short_description,requiredAction:row.required_action,dueDate,knownRansomwareCampaignUse:ransomware,forensicTriage:forensic,cwes,nvdUrl:'https://nvd.nist.gov/vuln/detail/'+cveID});
 }
 // Same diversified selection + display order as the live catalog, so
 // the capped display window keeps both the newest additions and the
 // overdue / known-ransomware entries instead of burying either class.
 return sortCisaKevForDisplay(selectCisaKevSubset([...unique.values()],safeLimit,nowMs),nowMs);
}/**
 * Storage guard: the CISA catalog changes rarely, but the refresh claim
 * fires every 15 minutes. Re-upserting the same 100 rows each time only
 * churns WAL and dead tuples on the free-tier disk (the failure mode
 * behind the earlier WAL/disk-full outage). When the stored source
 * metadata already describes exactly this catalog, the caller must skip
 * the row write and only touch the single source_registry freshness row.
 * Any missing/mismatched field means "changed" so a partial or legacy
 * metadata record can never suppress a needed write.
 */
export function isCisaKevCatalogUnchanged(metadata,catalog,cachedRecordCount){
 if(!metadata||typeof metadata!=='object'||Array.isArray(metadata))return false;
 if(!catalog||typeof catalog!=='object')return false;
 if(typeof catalog.catalogVersion!=='string'||!catalog.catalogVersion)return false;
 if(!Number.isInteger(catalog.count)||catalog.count<1)return false;
 if(!Number.isInteger(catalog.validatedCount)||catalog.validatedCount<1)return false;
 if(!Number.isInteger(cachedRecordCount)||cachedRecordCount<1)return false;
 return metadata.selection_version===CISA_KEV_SELECTION_VERSION
  &&metadata.catalog_version===catalog.catalogVersion
  &&metadata.catalog_date_released===catalog.dateReleased
  &&metadata.catalog_count===catalog.count
  &&metadata.validated_count===catalog.validatedCount
  &&metadata.cached_records===cachedRecordCount;
}
