import { useEffect, useRef, useState } from 'react';
import { readMedia,saveMedia } from '../../services/mediaStore';

export default function VideoWhiteboard({ sceneId,language,onFrame }) {
  const [loaded,setLoaded]=useState(null),[error,setError]=useState(''),[revision,retry]=useState(0),scene=useRef(null),api=useRef(null),latest=useRef(onFrame);latest.current=onFrame;
  const t=(ar,en)=>language==='ar'?ar:en;
  useEffect(()=>{
    let stopped=false,timer,saveTimer,rendering=false,queued=false,module;
    async function render(){if(stopped||!module||!scene.current)return;if(rendering){queued=true;return;}rendering=true;
      try{const value=scene.current;const bounds=module.convertToExcalidrawElements([{type:'rectangle',x:0,y:0,width:1280,height:720,opacity:0,strokeColor:'transparent',backgroundColor:'transparent',fillStyle:'solid',locked:true}]);
        const frame=await module.exportToCanvas({elements:[...bounds,...value.elements.filter(element=>!element.isDeleted)],files:value.files,appState:{...value.appState,exportBackground:true,viewBackgroundColor:'#ffffff',exportWithDarkMode:false},exportPadding:0,maxWidthOrHeight:1280});
        if(!stopped)latest.current(frame);
      }catch(cause){if(import.meta.env.DEV)console.error('Whiteboard load:',cause);if(!stopped)setError(t('تعذّر تجهيز السبورة للتسجيل.','Unable to prepare whiteboard recording.'));}finally{rendering=false;if(queued){queued=false;render();}}
    }
    async function save(){if(stopped||!scene.current)return;try{await saveMedia(new Blob([JSON.stringify(scene.current)],{type:'application/json'}),{name:'whiteboard.excalidraw'},{id:sceneId});}catch{if(!stopped)setError(t('تعذّر حفظ السبورة على الجهاز.','Unable to save the whiteboard on this device.'));}}
    function change(elements,appState,files){if(appState.viewBackgroundColor!=='#ffffff')api.current?.updateScene({appState:{viewBackgroundColor:'#ffffff'}});scene.current={elements,files,appState:{viewBackgroundColor:'#ffffff',scrollX:appState.scrollX,scrollY:appState.scrollY,zoom:appState.zoom,currentItemFontFamily:appState.currentItemFontFamily}};if(!timer)timer=setTimeout(()=>{timer=null;render();},120);clearTimeout(saveTimer);saveTimer=setTimeout(save,1000);}
    async function load(){try{
      window.EXCALIDRAW_ASSET_PATH=`${import.meta.env.BASE_URL}excalidraw/`;
      module=await import('@excalidraw/excalidraw');await import('@excalidraw/excalidraw/index.css');
      let initial;try{const saved=await readMedia(sceneId);if(saved)initial=JSON.parse(await saved.blob.text());}catch{/* An empty board remains usable. */}
      if(initial)initial.appState={...initial.appState,viewBackgroundColor:'#ffffff',theme:'light'};
      if(!stopped){scene.current=initial||{elements:[],files:{},appState:{viewBackgroundColor:'#ffffff'}};setLoaded({Component:module.Excalidraw,MainMenu:module.MainMenu,initial:scene.current,change});render();}
    }catch(cause){if(import.meta.env.DEV)console.error('Whiteboard load:',cause);if(!stopped)setError(t('تعذّر تحميل أدوات السبورة.','Unable to load whiteboard tools.'));}}
    setLoaded(null);setError('');load();return()=>{stopped=true;clearTimeout(timer);clearTimeout(saveTimer);if(scene.current)saveMedia(new Blob([JSON.stringify(scene.current)],{type:'application/json'}),{name:'whiteboard.excalidraw'},{id:sceneId}).catch(()=>{});};
  },[sceneId,revision]);
  if(!loaded)return <section className="video-whiteboard"><p role="status">{error||t('تحميل أدوات الرسم…','Loading drawing tools…')}</p>{error&&<button type="button" onClick={()=>retry(value=>value+1)}>{t('إعادة المحاولة','Retry')}</button>}</section>;
  const {Component,MainMenu}=loaded;
  return <section className="video-whiteboard" aria-label={t('الوايت بورد وأدوات التعليق','Whiteboard and annotation tools')}>
    <h2>{t('الوايت بورد والكتابة','Whiteboard and writing')}</h2>
    <div className="video-actions"><button type="button" title={t('قلم أصفر شفاف وعريض لتمييز جزء من الشرح، مثل قلم الفسفوري.','A wide, see-through yellow pen for marking part of the explanation, like a highlighter.')} onClick={()=>{api.current?.updateScene({appState:{currentItemStrokeColor:'#ffd43b',currentItemStrokeWidth:8,currentItemOpacity:35}});api.current?.setActiveTool({type:'freedraw'});}}>{t('قلم التظليل','Highlighter')}</button><button type="button" title={t('قلم أسود رفيع للكتابة والرسم الحر على اللوحة.','A thin black pen for writing and free drawing on the board.')} onClick={()=>{api.current?.updateScene({appState:{currentItemStrokeColor:'#1b1b1f',currentItemStrokeWidth:2,currentItemOpacity:100}});api.current?.setActiveTool({type:'freedraw'});}}>{t('قلم عادي','Regular pen')}</button></div>
    {error&&<p role="alert">{error}</p>}<div className="video-whiteboard-editor"><Component excalidrawAPI={value=>{api.current=value;}} langCode={language==='ar'?'ar-SA':'en'} theme="light" initialData={loaded.initial} onChange={loaded.change} UIOptions={{canvasActions:{changeViewBackgroundColor:false,export:{saveFileToDisk:true},loadScene:true,saveToActiveFile:false,toggleTheme:false}}}><MainMenu>
      <div className="video-whiteboard-hint" data-hover-hint={t('افتح رسمة محفوظة على جهازك (ملف ‎.excalidraw أو صورة صدّرتها مع تفعيل «تضمين المشهد») لتكمل عليها. ستحلّ محل الرسمة الحالية على اللوحة.','Open a drawing saved on your device (an .excalidraw file, or an image exported with "Embed scene") to keep working on it. It replaces what is on the board now.')}><MainMenu.DefaultItems.LoadScene/></div>
      <div className="video-whiteboard-hint" data-hover-hint={t('احفظ رسمة اللوحة الحالية كصورة PNG أو SVG على جهازك، أو انسخها. فعّل «تضمين المشهد» إذا أردت فتحها لاحقًا من «فتح» والتعديل عليها.','Save the current board as a PNG or SVG image on your device, or copy it. Turn on "Embed scene" to reopen it later with "Open" and keep editing.')}><MainMenu.DefaultItems.SaveAsImage/></div>
      <div className="video-whiteboard-hint" data-hover-hint={t('امسح كل ما على اللوحة لتبدأ من صفحة فارغة. سيُطلب منك التأكيد أولًا.','Clear everything on the board and start from a blank page. You will be asked to confirm first.')}><MainMenu.DefaultItems.ClearCanvas/></div>
    </MainMenu></Component></div>
    <p>{t('قلم، نص، سهم، أشكال، صور، ممحاة، تراجع وإعادة. التعليقات تدخل في الفيديو المسجّل وتُحفظ على هذا الجهاز.','Pen, text, arrows, shapes, images, eraser, undo and redo. Annotations appear in the recording and are saved on this device.')}</p>
  </section>;
}
