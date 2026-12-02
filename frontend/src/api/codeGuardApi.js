import {getToken} from "../auth/auth";
const API_BASE_URL="http://localhost:8081/api";
async function request(endpoint,options={}){const response=await fetch(`${API_BASE_URL}${endpoint}`,{...options,headers:{...(options.body?{"Content-Type":"application/json"}:{}),Accept:"application/json",...(getToken()?{Authorization:`Bearer ${getToken()}`}:{}),...(options.headers||{})}});const type=response.headers.get("content-type")||"";const data=type.includes("application/json")?await response.json():await response.text();if(!response.ok)throw new Error(typeof data==="string"?data:data?.message||data?.error||`Request failed: ${response.status}`);return data;}
export const getIncidents=()=>request("/incidents");
export const getIncident=id=>(!id||id==="undefined"||id==="null"?Promise.resolve(null):request(`/incidents/${id}`));
export const getIncidentHistory=id=>(!id||id==="undefined"||id==="null"?Promise.resolve([]):request(`/incidents/${id}/history`));
export const getIncidentExecution=id=>(!id||id==="undefined"||id==="null"?Promise.resolve(null):request(`/incidents/${id}/execution`));
export const investigateIncident=id=>request(`/incidents/${id}/investigate`,{method:"POST"});
export const approveIncident=id=>request(`/incidents/${id}/approve`,{method:"POST"});
export const rejectIncidentPatch=(id,feedback)=>request(`/incidents/${id}/reject`,{method:"POST",body:JSON.stringify({feedback})});
export const setupAgentEnvironment=id=>fetch(`http://localhost:9000/api/agents/setup/${id}`,{method:"POST",headers:{Accept:"application/json"}}).then(async response=>{const type=response.headers.get("content-type")||"";const data=type.includes("application/json")?await response.json():await response.text();if(!response.ok)throw new Error(typeof data==="string"?data:data?.message||data?.error||`Environment setup failed: ${response.status}`);return data;});
export const getAgentLiveSteps=id=>(!id||id==="undefined"||id==="null"?Promise.resolve({steps:[]}):fetch(`http://localhost:9000/api/agents/live/${id}`,{headers:{Accept:"application/json"}}).then(r=>r.ok?r.json():{steps:[]}).catch(()=>({steps:[]})));
export const getProjects=()=>request("/projects");
export const createProject=project=>request("/projects",{method:"POST",body:JSON.stringify(project)});
export const updateProject=(id,project)=>request(`/projects/${id}`,{method:"PUT",body:JSON.stringify(project)});
export const getProject=id=>(!id||id==="undefined"||id==="null"?Promise.resolve(null):request(`/projects/${id}`));
export const getAgentRuntime=()=>request("/agent-runtime");
export const getProjectTree=(id,path="")=>(!id||id==="undefined"||id==="null"?Promise.resolve([]):request(`/projects/${id}/tree?path=${encodeURIComponent(path)}`));
export const getProjectFile=(id,path)=>(!id||id==="undefined"||id==="null"?Promise.resolve({content:""}):request(`/projects/${id}/file?path=${encodeURIComponent(path)}`));
export const getProjectSummary=id=>(!id||id==="undefined"||id==="null"?Promise.resolve(null):request(`/projects/${id}/summary`));
export const updateProjectFile=(id,path,content)=>request(`/projects/${id}/file`,{method:"PATCH",body:JSON.stringify({path,content})});
export const checkProjectPath=path=>request(`/projects/check-path?path=${encodeURIComponent(path||"")}`);
export const saveProjectFiles=(id,files,repositoryPath)=>request(`/projects/${id}/files`,{method:"POST",body:JSON.stringify({files,repositoryPath:repositoryPath||null})});
export async function uploadProjectWorkspace(id,fileList,repositoryPath){
  const formData=new FormData();
  const arr=Array.from(fileList||[]);
  arr.forEach(file=>{
    formData.append("files",file);
    formData.append("relativePaths",file.webkitRelativePath||file.name);
  });
  if(repositoryPath) formData.append("repositoryPath",repositoryPath);
  const response=await fetch(`${API_BASE_URL}/projects/${id}/upload`,{
    method:"POST",
    headers:{Accept:"application/json",...(getToken()?{Authorization:`Bearer ${getToken()}`}:{})},
    body:formData
  });
  const type=response.headers.get("content-type")||"";
  const data=type.includes("application/json")?await response.json():await response.text();
  if(!response.ok)throw new Error(typeof data==="string"?data:data?.message||data?.error||`Upload failed: ${response.status}`);
  return data;
}
export const getMyTickets=()=>request("/tickets/my");export const getAllTickets=()=>request("/tickets");export const createIncidentFromTicket=id=>request(`/tickets/${id}/incident`,{method:"POST",body:JSON.stringify({})});
