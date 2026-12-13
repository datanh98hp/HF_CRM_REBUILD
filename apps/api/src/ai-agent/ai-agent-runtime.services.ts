import { createCipheriv,createDecipheriv,createHash,randomBytes } from 'node:crypto';
import { BadRequestException,Injectable,Logger } from '@nestjs/common';
import type { ActorContext } from '../common/actor-context.js';
import { PrismaService } from '../database/prisma.service.js';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service.js';
import { CustomersService } from '../customers/customers.service.js';
import { CustomerListQueryDto,LoanRequestListQueryDto } from '../customers/customer.dto.js';
import { PlansService } from '../plans/plans.service.js';
import { TasksService } from '../plans/tasks.service.js';
import { PlanListQueryDto } from '../plans/plans.dto.js';
import { ReportsService } from '../reports/reports.service.js';
import { ReportQueryDto,ReportType,ReportPeriod } from '../reports/reports.dto.js';
import type { WorkflowApprovalHandoff,WorkflowObserver,WorkflowPlan,WorkflowResult,WorkflowToolExecutor,ToolExecution } from './orchestration/workflow-orchestrator.js';
import { WorkflowOrchestrator } from './orchestration/workflow-orchestrator.js';

@Injectable()
export class AIAgentCryptoService {
  private readonly key:Buffer;
  constructor(config:RuntimeConfigService){this.key=createHash('sha256').update(config.value.authAccessTokenSecret).update(':ai-agent-workflow-payload:v1').digest();}
  encrypt(value:unknown):string{const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',this.key,iv),data=Buffer.concat([cipher.update(Buffer.from(JSON.stringify(value),'utf8')),cipher.final()]);return [iv,cipher.getAuthTag(),data].map(v=>v.toString('base64url')).join('.');}
  decrypt<T>(payload:string):T{const [iv,tag,data,extra]=payload.split('.');if(!iv||!tag||!data||extra!==undefined)throw new Error('AI_PAYLOAD_ENCRYPTION_FORMAT_INVALID');const decipher=createDecipheriv('aes-256-gcm',this.key,Buffer.from(iv,'base64url'));decipher.setAuthTag(Buffer.from(tag,'base64url'));return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data,'base64url')),decipher.final()]).toString('utf8')) as T;}
}
type Obj=Record<string,unknown>;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function obj(v:unknown):Obj{if(!v||typeof v!=='object'||Array.isArray(v))throw new BadRequestException({code:'AI_TOOL_ARGUMENTS_INVALID'});return v as Obj;}
function keys(v:Obj,a:string[]){if(Object.keys(v).some(k=>!a.includes(k)))throw new BadRequestException({code:'AI_TOOL_ARGUMENT_NOT_ALLOWED'});}
function str(v:unknown,f:string,m:number):string|undefined{if(v===undefined)return undefined;if(typeof v!=='string'||v.length>m)throw new BadRequestException({code:'AI_TOOL_ARGUMENT_INVALID',field:f});return v;}
function uuid(v:unknown,f:string):string|undefined{const s=str(v,f,36);if(s!==undefined&&!UUID.test(s))throw new BadRequestException({code:'AI_TOOL_ARGUMENT_INVALID',field:f});return s;}
function integer(v:unknown,f:string,min:number,max:number):number|undefined{if(v===undefined)return undefined;if(typeof v!=='number'||!Number.isInteger(v)||v<min||v>max)throw new BadRequestException({code:'AI_TOOL_ARGUMENT_INVALID',field:f});return v;}
function count(v:unknown):number|undefined{if(Array.isArray(v))return v.length;if(v&&typeof v==='object'){const r=v as Obj;if(Array.isArray(r.items))return r.items.length;if(Array.isArray(r.data))return r.data.length;}return undefined;}
@Injectable()
export class AIAgentToolExecutor implements WorkflowToolExecutor {
  constructor(private readonly customers:CustomersService,private readonly plans:PlansService,private readonly tasks:TasksService,private readonly reports:ReportsService){}
  async execute(i:{actorId:string;sessionId:string;toolName:string;arguments:Obj;signal:AbortSignal}):Promise<ToolExecution>{
    if(i.signal.aborted)throw new Error('WORKFLOW_CANCELLED');const actor:ActorContext={id:i.actorId,type:'STAFF'},a=obj(i.arguments);let output:unknown;
    switch(i.toolName){
      case 'customer.search':{keys(a,['search','branchId','status','page','pageSize','take','cursor']);const q=new CustomerListQueryDto();q.search=str(a.search,'search',160);q.branchId=uuid(a.branchId,'branchId');q.status=str(a.status,'status',64);if(q.status!==undefined&&!/^[A-Z0-9_]+$/.test(q.status))throw new BadRequestException({code:'AI_TOOL_ARGUMENT_INVALID',field:'status'});q.page=integer(a.page,'page',1,1000000);q.pageSize=integer(a.pageSize,'pageSize',5,100);q.take=integer(a.take,'take',1,100)??50;q.cursor=uuid(a.cursor,'cursor');output=await this.customers.list(actor,q);break;}
      case 'customer.get':{keys(a,['customerId']);const id=uuid(a.customerId,'customerId');if(!id)throw new BadRequestException({code:'AI_TOOL_ARGUMENT_INVALID'});output=await this.customers.detail(actor,id);break;}
      case 'loan-request.search':{keys(a,['customerId','page','pageSize','status','source','search']);const q=new LoanRequestListQueryDto();q.customerId=uuid(a.customerId,'customerId');q.page=integer(a.page,'page',1,1000000);q.pageSize=integer(a.pageSize,'pageSize',5,100);const status=str(a.status,'status',32);const source=str(a.source,'source',32);if(status!==undefined&&!['OPEN','CLOSED','CANCELLED'].includes(status))throw new BadRequestException({code:'AI_TOOL_ARGUMENT_INVALID',field:'status'});if(source!==undefined&&!['CUSTOMER','ADVISING'].includes(source))throw new BadRequestException({code:'AI_TOOL_ARGUMENT_INVALID',field:'source'});q.status=status as LoanRequestListQueryDto['status'];q.source=source as LoanRequestListQueryDto['source'];q.search=str(a.search,'search',120);output=await this.customers.listLoanRequests(actor,q);break;}
      case 'task.calendar':keys(a,[]);output=await this.tasks.calendar(actor);break;
      case 'plan.list':{keys(a,['branchId','cursor','take']);const q=new PlanListQueryDto();q.branchId=uuid(a.branchId,'branchId');q.cursor=uuid(a.cursor,'cursor');q.take=integer(a.take,'take',1,100)??50;output=await this.plans.list(actor,q);break;}
      case 'report.get':{keys(a,['reportType','query']);const type=str(a.reportType,'reportType',20);if(!type||!Object.values(ReportType).includes(type as ReportType))throw new BadRequestException({code:'AI_TOOL_ARGUMENT_INVALID'});const raw=a.query===undefined?{}:obj(a.query);keys(raw,['period','offset','branchId','adviserId']);const q=new ReportQueryDto();const period=str(raw.period,'period',16);if(period!==undefined&&!Object.values(ReportPeriod).includes(period as ReportPeriod))throw new BadRequestException({code:'AI_TOOL_ARGUMENT_INVALID',field:'period'});q.period=(period as ReportQueryDto['period'])??q.period;q.offset=integer(raw.offset,'offset',-120,120)??0;q.branchId=uuid(raw.branchId,'branchId');q.adviserId=uuid(raw.adviserId,'adviserId');output=await this.reports.getReport(actor,type,q);break;}
      default:throw new BadRequestException({code:'AI_TOOL_NOT_ALLOWED'});
    }
    if(i.signal.aborted)throw new Error('WORKFLOW_CANCELLED');return {kind:'SUCCEEDED',output,resultCount:count(output)};
  }
}
@Injectable()
export class AIAgentWorkflowObserver implements WorkflowObserver {
  private readonly logger=new Logger(AIAgentWorkflowObserver.name);
  record(e:Parameters<WorkflowObserver['record']>[0]):void{this.logger.log(JSON.stringify({type:e.type,workflowId:e.workflowId,actorId:e.actorId,stepId:e.stepId,status:e.status,durationMs:e.durationMs,resultCount:e.resultCount,errorCode:e.errorCode}));}
}
@Injectable()
export class AIAgentApprovalHandoff implements WorkflowApprovalHandoff {
  constructor(private readonly prisma:PrismaService){}
  async create(i:Parameters<WorkflowApprovalHandoff['create']>[0]):Promise<{handoffId:string}>{const r=await this.prisma.aIApprovalRequest.create({data:{sessionId:i.sessionId,workflowRunId:i.workflowId,requesterId:i.actorId,kind:i.approval.kind.slice(0,80),resourceId:i.approval.resourceId.slice(0,128),summary:i.approval.summary.slice(0,500)},select:{id:true}});return {handoffId:r.id};}
}
@Injectable()
export class AIAgentWorkflowWorkerService {
  private readonly logger=new Logger(AIAgentWorkflowWorkerService.name);
  constructor(private readonly prisma:PrismaService,private readonly crypto:AIAgentCryptoService,private readonly orchestrator:WorkflowOrchestrator){}
  async process(id:string):Promise<{status:string}>{
    const run=await this.prisma.aIWorkflowRun.findUnique({where:{id},select:{id:true,actorId:true,sessionId:true,status:true,planCiphertext:true}});
    if(!run)throw new Error('AI_WORKFLOW_NOT_FOUND');if(run.status!=='QUEUED')return {status:run.status};if(!run.planCiphertext){await this.fail(id,'WORKFLOW_PAYLOAD_UNAVAILABLE');return {status:'FAILED'};}
    const claim=await this.prisma.aIWorkflowRun.updateMany({where:{id,status:'QUEUED',cancellationRequestedAt:null},data:{status:'RUNNING',startedAt:new Date()}});if(claim.count!==1)return {status:'CANCELLED'};
    const controller=new AbortController();let polling=false;const timer=setInterval(()=>{if(polling)return;polling=true;void this.prisma.aIWorkflowRun.findUnique({where:{id},select:{cancellationRequestedAt:true}}).then(v=>{if(v?.cancellationRequestedAt)controller.abort(new Error('WORKFLOW_CANCELLED'));}).catch(()=>{}).finally(()=>{polling=false;});},500);timer.unref();
    try{const plan=this.crypto.decrypt<WorkflowPlan>(run.planCiphertext);const result=await this.orchestrator.execute({actorId:run.actorId,sessionId:run.sessionId,workflowId:id,plan,signal:controller.signal});await this.persist(id,result);return {status:result.status};}
    catch(e){this.logger.error('AI workflow execution failed',e instanceof Error?e.name:'UnknownError');await this.fail(id,'WORKFLOW_EXECUTION_FAILED');throw e;}finally{clearInterval(timer);}
  }
  private async persist(id:string,r:WorkflowResult):Promise<void>{const now=new Date();await this.prisma.$transaction(async tx=>{for(const s of r.steps)await tx.aIWorkflowStep.updateMany({where:{workflowRunId:id,stepKey:s.stepId},data:{status:s.status,resultCount:s.resultCount??null,durationMs:s.durationMs,errorCode:s.errorCode??null,completedAt:now,...(s.output===undefined?{}:{resultCiphertext:this.crypto.encrypt(s.output)})}});await tx.aIWorkflowRun.update({where:{id},data:{status:r.status,completedAt:['CANCELLED','TIMED_OUT','WAITING_APPROVAL'].includes(r.status)?null:now,durationMs:r.durationMs,errorCode:r.status==='CANCELLED'?'WORKFLOW_CANCELLED':r.status==='TIMED_OUT'?'WORKFLOW_TIMEOUT':null}});});}
  private async fail(id:string,code:string){await this.prisma.aIWorkflowRun.updateMany({where:{id,status:{in:['QUEUED','RUNNING']}},data:{status:'FAILED',errorCode:code,completedAt:new Date()}});}
}
