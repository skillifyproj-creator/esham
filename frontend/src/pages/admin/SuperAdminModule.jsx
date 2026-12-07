import AnnouncementsPanel from '../../components/admin/AnnouncementsPanel';
import CourseReviewActivityPage from '../shared/CourseReviewActivityPage';
import { CourseReviewQueue } from '../shared/CourseReviewAdminPages';
import AdminUsersPage, { AdminUserCountCard } from './AdminUsersPage';
import { useAccountSession } from '../../context/AccountSessionContext';
import AccountGateStatus from '../../components/shared/AccountGateStatus';
import { canManageUsers } from '../../services/adminUsers';
import { loadAdminOverview, loadAdminCategories, loadCategoryAdministrators, loadCategoryAssignments, saveCategoryAssignments, saveAdminCategory, setAdminCategoryStatus } from '../../services/adminIntegration';
import { listAdminActivity } from '../../services/platformModerationApi';

import {Children,createContext,useContext,useMemo,useState,useEffect} from 'react';
import {Navigate,NavLink,Outlet,Link,useLocation} from 'react-router';

import '../../styles/super-admin.css';
import Icon from '../../components/Icon';
import SharedModal from '../../components/Modal';
import AdminWorkspace from '../../components/admin/AdminWorkspace';
import {usePreferences} from '../../context/PreferencesContext';
import {translateAdminText} from '../../i18n/adminCopy';
import AdminText from '../../components/admin/AdminText';
import AdminDate from '../../components/admin/AdminDate';
import PageLoader from '../../components/shared/PageLoader';
const C=createContext(null),useData=()=>useContext(C),nav=[['/admin','dashboard','grid'],['/admin/admins','admins','users'],['/admin/users','users','user'],['/admin/courses','courses','book'],['/admin/categories','categories','tag'],['/admin/reports','reports','chart'],['/admin/announcements','announcements','megaphone'],['/admin/notifications','notifications','bell'],['/admin/activity','activity','history'],['/admin/moderation','moderation','shield']];
const date=v=>v?new Date(v).toLocaleDateString('ar',{year:'numeric',month:'short',day:'numeric'}):'—',statusLabel={active:'نشط',inactive:'معطّل',published:'منشور',pending:'قيد المراجعة',rejected:'مرفوض',draft:'مسودة'},roleLabel={learner:'متعلم',instructor:'مدرب',both:'متعلم ومدرب',super_admin:'Super Admin',category_admin:'Category Admin'};
function Provider(){
 const account=useAccountSession(),{language}=usePreferences();const identity=account.session?.profile?.id;
 const [revision,refresh]=useState(0),[state,setState]=useState({id:null,data:null,loading:true,error:''});
 useEffect(()=>{const c=new AbortController();setState({id:identity,data:null,loading:true,error:''});
 Promise.all([loadAdminOverview(c.signal),loadAdminCategories(c.signal),loadCategoryAdministrators(c.signal),listAdminActivity(c.signal)]).then(([overview,categories,admins,activity])=>{if(!c.signal.aborted)setState({id:identity,data:{overview,categories,admins,activity},loading:false,error:''})}).catch(e=>{if(!c.signal.aborted)setState({id:identity,data:null,loading:false,error:e.message})});return()=>c.abort();},[identity,revision]);
 const current=state.id===identity?state:{data:null,loading:true,error:''};
 const value={...current,overview:current.data?.overview,categories:(current.data?.categories||[]).map(x=>({...x,name:language==='ar'?x.nameAr:x.nameEn,status:x.isActive?'active':'inactive'})),admins:current.data?.admins||[],activity:current.data?.activity||[],reload:()=>refresh(n=>n+1)};
 return <C.Provider value={value}><Outlet/></C.Provider>;
}
function DataStatus(){const d=useData(),{language}=usePreferences();if(!d.error)return <PageLoader/>;return <section className="sa-panel"><p role={d.error?'alert':'status'}>{d.error||(language==='ar'?'جارٍ تحميل بيانات الخادم…':'Loading server data…')}</p>{d.error&&<button className="sa-button" onClick={d.reload}>{language==='ar'?'إعادة المحاولة':'Retry'}</button>}</section>}
export function SuperAdminRoutes(){
 const account=useAccountSession(),{language}=usePreferences();
 if(account.status==='anonymous')return <Navigate to="/login" replace/>;
 if(account.status!=='authenticated')return <AccountGateStatus account={account}/>;
 if(!canManageUsers(account.session))return <p role="alert">{language==='ar'?'هذه الصفحة للمدير العام فقط.':'GeneralAdmin membership is required.'}</p>;
 return <Provider/>;
}
export function SuperAdminLayout(){const session=useAccountSession();return <AdminWorkspace variant="sa" links={nav.filter(([to])=> !["/admin/users","/admin/admins"].includes(to) || canManageUsers(session.session)).map(([to,label,icon])=>({to,label,icon,end:to==="/admin"}))} profileName={session.session?.profile?.name || "—"} profileRole={canManageUsers(session.session)?"GeneralAdmin":"—"} notificationTo="/admin/notifications"/>}
function PageHead({title,description,action}){const {language}=usePreferences();return <div className="sa-page-head"><div><h1>{translateAdminText(title,language)}</h1><p>{translateAdminText(description,language)}</p></div>{action}</div>}
function Card({to,icon,label,value,note}){const c=<><span className="sa-card-icon"><Icon name={icon} size={19}/></span><span className="sa-card-label"><AdminText text={label}/></span><strong>{value}</strong><small><AdminText text={note}/></small></>;return to?<Link className="sa-stat-card" to={to}>{c}</Link>:<div className="sa-stat-card">{c}</div>}
function Table({headers,children}){const {language}=usePreferences();return <div className="sa-table-wrap"><table><thead><tr>{headers.map(h=><th key={h}>{translateAdminText(h,language)}</th>)}</tr></thead><tbody>{Children.count(children)>0?children:<tr><td colSpan={headers.length} className="sa-empty">{translateAdminText("لا توجد بيانات",language)}</td></tr>}</tbody></table></div>}
function Pill({value}){const {language}=usePreferences();return <span className={`sa-pill ${value}`}><Icon name={value==="active"||value==="published"?"check-circle":value==="pending"?"history":value==="rejected"||value==="inactive"?"x-circle":"info"} size={14}/>{translateAdminText(statusLabel[value]||value,language)}</span>}
function Modal({title,onClose,children}){const {language}=usePreferences();return <SharedModal title={translateAdminText(title,language)} onClose={onClose}>{children}</SharedModal>}
function Dashboard(){const session=useAccountSession();const d=useData(),n=d.overview?.statusCounts||{},total=d.overview?.totalCourses||1;if(d.loading||d.error||!d.overview)return <DataStatus/>;return <><PageHead title={session.session?.profile?.name || "إدارة المنصة"} description="نظرة عامة على أداء منصة إسهام وإدارتها."/><div className="sa-stats"><AdminUserCountCard/><Card to="/admin/courses" icon="book" label="إجمالي الكورسات" value={d.overview.totalCourses} note="جميع الحالات"/><AdminUserCountCard administratorsOnly/><Card to="/admin/courses?status=pending" icon="history" label="قيد المراجعة" value={d.overview.pendingReviewCourses} note="بانتظار Category Admin"/></div><div className="sa-dashboard-grid"><section className="sa-panel"><div className="sa-panel-head"><div><h2><AdminText text={"حالة الكورسات"} /></h2><p><AdminText text={"التوزيع حسب حالة النشر"} /></p></div><Link to="/admin/courses"><AdminText text={"كل الكورسات ←"} /></Link></div>{[['published','منشورة'],['pending','قيد المراجعة'],['rejected','مرفوضة']].map(([key,label])=><div className="sa-progress-row" key={key}><div><span><AdminText text={label}/></span><b>{n[key]}</b></div><div className="sa-progress"><i className={key} style={{width:`${n[key]/total*100}%`}}/></div></div>)}</section><section className="sa-panel"><div className="sa-panel-head"><div><h2><AdminText text={"ملخص المديرين"} /></h2><p><AdminText text={"إدارة صلاحيات التصنيفات"} /></p></div><Link to="/admin/admins"><AdminText text={"إدارة المديرين ←"} /></Link></div><p><Link to="/admin/admins">GeneralAdmin / CategoryAdmin</Link></p><p className="sa-helper"><AdminText text={"يتولى مديرو التصنيفات مراجعة كورسات تصنيفاتهم."} /></p></section></div><section className="sa-panel"><div className="sa-panel-head"><div><h2><AdminText text={"نشاط المنصة"} /></h2><p><AdminText text={"أحدث الإجراءات الإدارية"} /></p></div><Link to="/admin/activity"><AdminText text={"عرض الكل ←"} /></Link></div><ActivityRows items={d.activity.slice(0,4)}/></section></>}
function ActivityRows({items}){const {language}=usePreferences();return <div className="sa-activity-list">{!items.length&&<p>{language==='ar'?'لا يوجد نشاط مسجل.':'No recorded activity.'}</p>}{items.map(a=><div className="sa-activity-row" key={a.id}><span className="sa-activity-mark"><Icon name="history" size={16}/></span><div><strong>{a.targetName||a.targetType}</strong><small>{a.actorName} - {a.action}</small><p>{a.details}</p></div><time><AdminDate value={a.createdAt}/></time></div>)}</div>}
function Filters({q,setQ,children}){return <div className="sa-filters"><span className="sa-search-icon"><Icon name="search" size={17}/></span><input value={q} onChange={e=>setQ(e.target.value)} placeholder={translateAdminText("ابحث بالاسم أو البريد الإلكتروني…",usePreferences().language)}/>{children}</div>}function AdminsPage(){const d=useData();return <AdminUsersPage administratorsOnly onCreated={d.reload} categories={d.categories}/>}
function UsersPage(){return <AdminUsersPage/>}
function CoursesPage(){return <CourseReviewQueue/>}function CategoriesPage(){
 const {language}=usePreferences(),t=(a,e)=>language==='ar'?a:e,d=useData();
 const [edit,setEdit]=useState(null),[assignments,setAssignments]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function openEdit(c){setError('');setBusy(true);try{const state=c.id?await loadCategoryAssignments(c.id):null;setAssignments(state);setEdit(c);}catch(e){setError(e.message)}finally{setBusy(false)}}
 async function save(e){e.preventDefault();if(busy)return;setBusy(true);setError('');const f=new FormData(e.currentTarget);let saved;
 try{
  const ar=String(f.get('nameAr')).trim(),en=String(f.get('nameEn')).trim();
  if(d.categories.some(c=>c.id!==edit.id&&(c.nameAr.toLocaleLowerCase()===ar.toLocaleLowerCase()||c.nameEn.toLocaleLowerCase()===en.toLocaleLowerCase())))throw new Error(t('اسم التصنيف مستخدم بالفعل.','A category with this name already exists.'));
  saved=await saveAdminCategory(edit.id,{nameAr:String(f.get('nameAr')).trim(),nameEn:String(f.get('nameEn')).trim(),descriptionAr:String(f.get('descriptionAr')||''),descriptionEn:String(f.get('descriptionEn')||''),parentCategoryId:f.get('parentCategoryId')||null,displayOrder:Number(f.get('displayOrder'))});
  const state=assignments||await loadCategoryAssignments(saved.id);setEdit(saved);setAssignments(state);
  const ids=f.getAll('adminIds');if(JSON.stringify([...ids].sort())!==JSON.stringify([...state.userIds].sort())){const next=await saveCategoryAssignments(saved.id,ids,state.version);setAssignments(next)}
  setEdit(null);d.reload();
 }catch(e){setError((saved?t('تم حفظ معلومات التصنيف؛ تعذّر حفظ الإسناد: ','Category details saved; assignment save failed: '):'')+e.message);if(saved)d.reload();}finally{setBusy(false)}}
 async function status(c){if(busy)return;setBusy(true);setError('');try{await setAdminCategoryStatus(c.id,!c.isActive);d.reload()}catch(e){setError(e.message)}finally{setBusy(false)}}
 if(d.loading||d.error)return <DataStatus/>;
 const options=[...d.admins,...(assignments?.userIds||[]).filter(id=>!d.admins.some(a=>a.id===id)).map(id=>({id,name:id,unavailable:true}))];
 return <><PageHead title="التصنيفات" description="إدارة تصنيفات المنصة وربطها بمديري التصنيفات." action={<button className="sa-button primary" disabled={busy} onClick={()=>openEdit({})}><AdminText text="＋ إضافة تصنيف"/></button>}/>{error&&!edit&&<p role="alert">{error}</p>}
 <section className="sa-panel"><Table headers={['التصنيف','الكورسات','المتعلمون','Category Admin','الحالة','الإجراءات']}>{d.categories.map(c=><tr key={c.id}><td><b>{c.name}</b></td><td>{c.courseCount}</td><td>{c.learnerCount}</td><td>{c.adminIds.map(id=>d.admins.find(a=>a.id===id)?.name||id).join('، ')||t('غير معيّن','Unassigned')}</td><td><Pill value={c.status}/></td><td><div className="sa-actions"><button className="sa-text-button" disabled={busy} onClick={()=>openEdit(c)}><AdminText text="تعديل / إسناد مدير"/></button><button className="sa-text-button" disabled={busy} onClick={()=>status(c)}>{c.isActive?t('إلغاء التفعيل','Deactivate'):t('تفعيل','Activate')}</button></div></td></tr>)}</Table></section>
 {edit&&<Modal title={edit.id?'تعديل التصنيف':'إضافة تصنيف'} onClose={()=>{if(!busy)setEdit(null)}}><form className="sa-form" onSubmit={save}>
 <label>{t('اسم التصنيف بالعربية','Category name (Arabic)')}<input name="nameAr" required maxLength={200} defaultValue={edit.nameAr||''} disabled={busy}/></label>
 <label>{t('اسم التصنيف بالإنجليزية','Category name (English)')}<input name="nameEn" required maxLength={200} defaultValue={edit.nameEn||''} disabled={busy}/></label>
 <label>{t('الوصف بالعربية','Description (Arabic)')}<textarea name="descriptionAr" maxLength={2000} defaultValue={edit.descriptionAr||''} disabled={busy}/></label>
 <label>{t('الوصف بالإنجليزية','Description (English)')}<textarea name="descriptionEn" maxLength={2000} defaultValue={edit.descriptionEn||''} disabled={busy}/></label>
 <label>{t('التصنيف الأب','Parent category')}<select name="parentCategoryId" defaultValue={edit.parentCategoryId||''} disabled={busy}><option value="">{t('بدون','None')}</option>{d.categories.filter(c=>c.id!==edit.id).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 <label>{t('ترتيب العرض','Display order')}<input name="displayOrder" type="number" min={0} defaultValue={edit.displayOrder||0} disabled={busy}/></label>
 <fieldset disabled={busy}><legend>{t('مديرو التصنيف الحاليون','Existing CategoryAdmin accounts')}</legend>{options.map(a=><label className="sa-check" key={a.id}><input type="checkbox" name="adminIds" value={a.id} defaultChecked={assignments?.userIds.includes(a.id)}/>{a.name||a.email}{a.name&&a.email?` (${a.email})`:''}{a.unavailable&&' '+t('(لم يعد يحمل الدور؛ أزل الإسناد قبل الحفظ)','(role removed; deselect before saving)')}</label>)}{!options.length&&<p>{t('لا توجد حسابات CategoryAdmin. لا يتم إنشاء حسابات هنا.','No CategoryAdmin accounts exist. Accounts are not created here.')}</p>}</fieldset>
 {error&&<p role="alert">{error}</p>}<div className="sa-form-actions"><button type="button" className="sa-button" disabled={busy} onClick={()=>setEdit(null)}>{t('إلغاء','Cancel')}</button><button className="sa-button primary" disabled={busy}>{t('حفظ','Save')}</button></div></form></Modal>}</>;
}
function ReportsPage(){const d=useData(),total=d.overview?.totalCourses||1;if(d.loading||d.error||!d.overview)return <DataStatus/>;return <><PageHead title="التقارير" description="مؤشرات موجزة عن نشاط المنصة."/><div className="sa-stats"><AdminUserCountCard/><Card icon="book" label="نمو الكورسات" value={d.overview.totalCourses} note="إجمالي الكورسات"/><Card icon="history" label="قيد المراجعة" value={d.overview.pendingReviewCourses} note="بانتظار مدير التصنيف"/><Card icon="tag" label="التصنيفات" value={d.categories.length} note="التصنيفات المسجلة"/></div><div className="sa-dashboard-grid"><section className="sa-panel"><h2><AdminText text={"الكورسات حسب الحالة"} /></h2>{[['published','منشورة'],['pending','قيد المراجعة'],['rejected','مرفوضة'],['draft','مسودة'],['changes_requested','مطلوب تعديلات'],['approved','معتمدة وغير منشورة']].map(([s,l])=>{const n=d.overview.statusCounts[s]||0;return <div className="sa-progress-row" key={s}><div><span><AdminText text={l}/></span><b>{n}</b></div><div className="sa-progress"><i className={s} style={{width:`${n/total*100}%`}}/></div></div>})}</section><section className="sa-panel"><h2><AdminText text={"الكورسات حسب التصنيف"} /></h2>{d.categories.map(c=><div className="sa-report-line" key={c.id}><span><AdminText text={c.name}/></span><b>{c.courseCount}</b></div>)}</section></div><section className="sa-panel"><div className="sa-panel-head"><div><h2><AdminText text={"نشاط المنصة"} /></h2><p><AdminText text={"آخر الإجراءات المسجلة"} /></p></div><Link to="/admin/activity"><AdminText text={"سجل النشاط ←"} /></Link></div><ActivityRows items={d.activity.slice(0,4)}/></section></>}
function AnnouncementsPage(){return <AnnouncementsPanel/>}
function ActivityPage(){return <CourseReviewActivityPage/>}
export {Dashboard,AdminsPage,UsersPage,CoursesPage,CategoriesPage,ReportsPage,AnnouncementsPage,ActivityPage};