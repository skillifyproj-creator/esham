import VideoScreeningPanel from "../../components/video/VideoScreeningPanel";
import { screenVideoWithGemini } from '../../services/cloudVideoReview';
import { matchingScreening } from '../../services/videoSafetyPolicy';
import { requestVideoHumanReview } from '../../services/courseReviewApi';
import Icon from '../../components/Icon';
import VideoTimeline from '../../components/video/VideoTimeline';
import VideoWhiteboard from '../../components/video/VideoWhiteboard';
import ScreenAnnotations from '../../components/video/ScreenAnnotations';
import VideoPresentation from '../../components/video/VideoPresentation';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { usePreferences } from '../../context/PreferencesContext';
import { localized } from '../../data/instructorCourseWorkspace';
import { courseRequest, curriculumPath, mapCourse, mapSection } from '../../services/curriculumApi';
import { loadLessonMedia, hydrateLessonVideo, uploadLessonVideo, persistVideoSource, videoDraftKey } from '../../services/lessonMediaApi';
import { inspectVideo, recordingMimeType, trimVideo, validateTrim } from '../../services/videoProcessing';
import { formatBytes, readMedia, saveMedia, validateVideo } from '../../services/mediaStore';
import useStoredMedia from '../../hooks/useStoredMedia';
import '../../styles/lesson-video-workflow.css';

import PageLoader from '../../components/shared/PageLoader';
export default function LessonVideoWorkflow({ mode }) {
  const { courseId, sectionId, lessonId } = useParams();
  const { language } = usePreferences();
  const [data, setData] = useState(null), [loadError, setLoadError] = useState('');
  useEffect(() => {
    const controller = new AbortController(); setData(null); setLoadError('');
    (async () => {
      const [detail, sections, attachments] = await Promise.all([
        courseRequest(`/courses/${courseId}`, undefined, 'GET', controller.signal),
        courseRequest(curriculumPath(courseId), undefined, 'GET', controller.signal),
        loadLessonMedia(courseId, sectionId, lessonId, controller.signal),
      ]);
      const section = sections.find(item => item.id === sectionId);
      const lesson = section?.lessons.find(item => item.id === lessonId);
      if (!lesson || lesson.contentType !== 'video') throw new Error('Save this lesson as Video before opening the video environment.');
      const key = videoDraftKey(detail.owner.id, courseId, sectionId, lessonId);
      let pending;
      try { const saved = JSON.parse(localStorage.getItem(key)); if (saved && !saved.backendAssetId && await readMedia(saved.mediaId)) pending = saved; } catch { /* The server remains authoritative for saved attachments. */ }
      const video = pending || await hydrateLessonVideo(attachments.find(item => item.isPrimary), controller.signal);
      if (!controller.signal.aborted) setData({ workspace: { course: mapCourse(detail), sections: sections.map(mapSection) }, key, video, currentVideo: attachments.find(item => item.isPrimary) });
    })().catch(error => { if (!controller.signal.aborted) setLoadError(error.message); });
    return () => controller.abort();
  }, [courseId, sectionId, lessonId]);
  if (!data && !loadError) return <PageLoader />;
  if (!data) return <main className="container section"><p role={loadError ? 'alert' : 'status'}>{loadError || (language === 'ar' ? 'جارٍ تحميل فيديو الدرس…' : 'Loading lesson video…')}</p><Link to={`/instructor/courses/${courseId}/sections/${sectionId}/lessons/${lessonId}/edit`}>{language === 'ar' ? 'العودة إلى الدرس' : 'Back to lesson'}</Link></main>;
  return <VideoEnvironment key={`${courseId}:${sectionId}:${lessonId}`} mode={mode} data={data} />;
}

function VideoEnvironment({ mode, data }) {
  const { courseId, sectionId, lessonId } = useParams();
  const { language } = usePreferences();
  const location = useLocation(), navigate = useNavigate();
  const t = (ar, en) => language === 'ar' ? ar : en;
  const workspace = data.workspace;
  const section = workspace?.sections.find(item => String(item.id) === String(sectionId));
  const lesson = section?.lessons.find(item => String(item.id) === String(lessonId));
  const base = `/instructor/courses/${courseId}/sections/${sectionId}/lessons/${lessonId}/video`;
  const key = data.key;
  const [metadata, setMetadata] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key)), incoming = location.state?.video;
      return incoming && incoming.mediaId !== saved?.mediaId ? incoming : data.video || incoming || null;
    }
    catch { return data.video || null; }
  });
  const media = useStoredMedia(metadata?.mediaId);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [progress, setProgress] = useState(0), [captureNotice,setCaptureNotice]=useState('');
  const [scanning, setScanning] = useState(false), [scanProgress, setScanProgress] = useState(null);
  const [start, setStart] = useState(0), [end, setEnd] = useState(metadata?.durationSeconds || 0), [improveAudio, setImproveAudio] = useState(false);
  const [devices, setDevices] = useState([]), [cameraId, setCameraId] = useState(''), [micId, setMicId] = useState('');
  const [cameraOn, setCameraOn] = useState(true), [micOn, setMicOn] = useState(true);
  const [layout, setLayout] = useState(location.state?.selectedLayout || 'camera');
  const [recording, setRecording] = useState(false), [paused, setPaused] = useState(false), [seconds, setSeconds] = useState(0);
  const [screenActive,setScreenActive]=useState(false),[annotations,setAnnotations]=useState(true),[audioLevel,setAudioLevel]=useState(0);
  const presentationFrame=useRef(null),annotationFrame=useRef(null),meterTick=useRef(0);
  const camera = useRef(null), screen = useRef(null), canvas = useRef(null), board = useRef(null), player = useRef(null);
  const resources = useRef({ streams: [], frame: null, recorder: null, audio: null, destination:null,analyser:null });
  const settings = useRef({ layout, cameraOn, annotations }); settings.current = { layout, cameraOn, annotations };
  const abort = useRef(null), active = useRef(true);
  const flow = location.state || {};
  const duration = Number(metadata?.durationSeconds) || 0;
  const titles = { source: t('إضافة فيديو للدرس', 'Add lesson video'), setup: t('إعداد التسجيل', 'Recording setup'), record: t('تسجيل الفيديو', 'Record video'), preview: t('معاينة الفيديو', 'Video preview'), edit: t('تعديل الفيديو', 'Edit video') };

  function release() {
    const current = resources.current;
    if (current.recorder && current.recorder.state !== 'inactive') current.recorder.stop();
    cancelAnimationFrame(current.frame);
    current.streams.forEach(stream => stream.getTracks().forEach(track => track.stop()));
    current.audio?.close().catch(() => {});
    if (camera.current) camera.current.srcObject = null;
    if (screen.current) screen.current.srcObject = null;
    resources.current = { streams: [], frame: null, recorder: null, audio: null, destination:null,analyser:null };
    if(active.current){setScreenActive(false);setAudioLevel(0);}
  }
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; abort.current?.abort(); release(); };
  }, [mode]);
  useEffect(() => { setEnd(duration); }, [duration]);
  useEffect(() => {
    if (!recording && !busy) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [recording, busy]);
  useEffect(() => {
    if (!recording || paused) return;
    const timer = setInterval(() => setSeconds(value => value + 1), 1000);
    return () => clearInterval(timer);
  }, [recording, paused]);
  const cloudErrors = {
    'screening-consent': t('وافق أولًا على إرسال نسخة الفيديو إلى Google، أو اختر الفحص المحلي.', 'Consent to send the video to Google first, or select local screening.'),
    'screening-key-missing': t('مفتاح خدمة فحص الفيديو غير مضبوط. لم يُرسل الفيديو إلى Google.', 'The video review service key is missing. Video was not sent to Google.'),
    'screening-cloud-unavailable': t('خدمة فحص الفيديو لا تستجيب حاليًا (قد تكون في وضع السكون). انتظر دقيقة ثم أعد الفحص.', 'The video review service is not responding (it may be waking up). Wait a minute and retry.'),
    'screening-unavailable': t('خدمة فحص الفيديو لا تستجيب حاليًا (قد تكون في وضع السكون). انتظر دقيقة ثم أعد الفحص.', 'The video review service is not responding (it may be waking up). Wait a minute and retry.'),
    'screening-unauthorized': t('انتهت جلستك أو لم يتم التحقق منها. سجّل الدخول من جديد ثم أعد الفحص.', 'Your session expired or could not be verified. Sign in again and retry.'),
    'screening-forbidden': t('فحص الفيديو متاح لحسابات المدرّبين فقط.', 'Video screening is available to instructor accounts only.'),
    'screening-key-invalid': t('مفتاح خدمة Google للفحص غير صالح. يجب على مسؤول المنصة تحديثه.', 'The Google review key is invalid. A platform administrator must update it.'),
    'screening-model': t('نموذج الذكاء الاصطناعي المضبوط للفحص غير متاح. يجب على مسؤول المنصة تحديث إعداد النموذج.', 'The configured AI model is unavailable. A platform administrator must update the model setting.'),
    'screening-google': t('خدمة Google لم تستطع تحليل الفيديو الآن. أعد المحاولة بعد قليل.', 'Google could not analyse the video right now. Retry shortly.'),
    'screening-incomplete': t('لم يكتمل تحليل الفيديو. أعد الفحص.', 'The video analysis did not finish. Retry the scan.'),
    'screening-result': t('وصلت نتيجة غير مكتملة من خدمة الفحص. أعد الفحص.', 'The review service returned an incomplete result. Retry the scan.'),
    'screening-file': t('لم يُعثر على ملف الفيديو المحفوظ في هذا المتصفح. اختر الفيديو مجددًا.', 'The saved video file was not found in this browser. Choose the video again.'),
    'screening-cloud-size': t('فحص الفيديو الحالي يدعم فيديو حتى 20MB. استخدم ملفًا أصغر أو الفحص المحلي.', 'Video review currently supports videos up to 20MB. Use a smaller file or local screening.'),
    'screening-cloud-format': t('فحص الفيديو الحالي يدعم MP4 وWebM حتى 10 دقائق.', 'Video review currently supports MP4 and WebM up to 10 minutes.'),
    'screening-rate-limit': t('الخدمة مشغولة أو وصلت حد الطلبات. انتظر قليلًا ثم أعد المحاولة.', 'The service is busy or the request limit was reached. Wait and retry.'),
    'screening-timeout': t('انتهت مهلة فحص الفيديو؛ لم تُعتمد نتيجة للفيديو.', 'Video review timed out; no result was approved.'),
  };
  const message = cause => cloudErrors[cause?.message] || (/^screening-/.test(cause?.message || '')
    ? `${t('تعذّر إكمال فحص AI. أعد المحاولة بعد قليل. لم يتم اعتماد الفيديو، والملف ما زال محفوظًا كمسودة.', 'AI screening could not finish. Retry shortly. Video was not approved and remains a saved draft.')} (${cause.message})`
    : cause?.name === 'NotAllowedError' || cause?.name === 'PermissionDeniedError'
    ? t('لم يُسمح بالوصول إلى الجهاز أو أُلغيت مشاركة الشاشة. يمكنك المحاولة مجددًا أو اختيار ملف.', 'Device access was denied or screen sharing was cancelled. Retry or choose a file.')
    : cause?.name === 'NotFoundError' ? t('لم يتم العثور على الكاميرا أو الميكروفون المطلوب.', 'The selected camera or microphone was not found.')
    : cause?.name === 'NotReadableError' ? t('تعذّر قراءة الكاميرا أو الميكروفون. أغلق أي تطبيق يستخدمهما، أو أطفئهما لتسجيل الشاشة فقط.', 'Camera or microphone could not be read. Close other apps using them, or disable them to record the screen only.')
    : cause?.message === 'screen-unavailable' ? t('مشاركة الشاشة غير مدعومة هنا. افتح الموقع في متصفح سطح مكتب عبر HTTPS أو localhost.', 'Screen sharing is unavailable here. Open the site in a desktop browser over HTTPS or localhost.')
    : cause?.message === 'recorder-unavailable' ? t('المتصفح لا يدعم تسجيل الفيديو بهذا المسار. افتح الموقع بمتصفح حديث أو ارفع فيديو جاهزًا.', 'This browser cannot record video in this workflow. Use a current browser or upload a video.')
    : cause?.message === 'empty-file' ? t('لم ينتج التسجيل ملف فيديو. أبقِ صفحة التسجيل ظاهرة، ثم أعد المحاولة.', 'No video frames were recorded. Keep the recording page visible and retry.')
    : cause?.name === 'QuotaExceededError' ? t('مساحة التخزين المحلية ممتلئة. وفر مساحة أو استخدم متصفحًا آخر.', 'Local storage is full. Free space or use another browser.')
    : cause?.message === 'video-size' ? t('اختر فيديو غير فارغ بحجم أقصى 2GB.', 'Choose a non-empty video up to 2GB.')
    : /video-(codec|type|metadata|duration)/.test(cause?.message || '') ? t('تعذّر تشغيل صيغة الفيديو. جرّب MP4 أو WebM بترميز يدعمه المتصفح.', 'This video cannot be played. Try MP4 or WebM with a codec supported by your browser.')
    : cause?.message === 'invalid-trim' ? t('اختر بداية ونهاية ضمن مدة الفيديو، بفاصل لا يقل عن 0.1 ثانية.', 'Choose start and end within the video duration, at least 0.1 seconds apart.')
    : cause?.message === 'device-selection' ? t('فعّل الكاميرا لهذا الشكل، أو اختر السبورة لتسجيل الصوت دون كاميرا.', 'Enable the camera for this layout, or choose whiteboard to record without a camera.')
    : cause?.message?.startsWith('Video save failed') || cause?.message?.includes('draft') || cause?.message?.includes('video') ? cause.message
    : t('تعذّرت العملية. تحقق من دعم المتصفح ومساحة التخزين، ثم حاول مجددًا.', 'The operation failed. Check browser support and available storage, then retry.'));
  function keep(value) {
    localStorage.setItem(key, JSON.stringify(value));
    setMetadata(value);
  }
  function move(next, value = metadata) { navigate(`${base}/${next}`, { state: { ...flow, video: value, selectedLayout: layout, cameraId, micId, cameraOn, micOn } }); }
  async function upload(file) {
    if (!file || busy) return;
    setError(''); setBusy(true);
    try {
      validateVideo(file);
      const dimensions = await inspectVideo(file);
      const saved = await saveMedia(file, { name: file.name, ...dimensions });
      const value = { ...saved, mediaId: saved.id, size: formatBytes(saved.sizeBytes), encoding: file.type || file.name.split('.').pop(), quality: `${dimensions.width}×${dimensions.height}` };
      if (!active.current) return;
      keep(value); move('preview', value);
    } catch (cause) { if (active.current) setError(message(cause)); }
    finally { if (active.current) setBusy(false); }
  }
  function paint(schedule=true) {
    const target = canvas.current;
    if (!target) return;
    const ctx = target.getContext('2d'), w = target.width, h = target.height;
    ctx.fillStyle = '#172f3c'; ctx.fillRect(0, 0, w, h);
    const selected = settings.current.layout;
    const draw = (video, x, y, width, height) => { if (video?.readyState >= 2) ctx.drawImage(video, x, y, width, height); };
    if (selected === 'camera') draw(camera.current, 0, 0, w, h);
    else if (selected === 'board' || selected === 'file') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); const file=selected==='file'?presentationFrame.current:null;if(file){const ratio=Math.min(w/file.width,h/file.height);ctx.drawImage(file,(w-file.width*ratio)/2,(h-file.height*ratio)/2,file.width*ratio,file.height*ratio);}}
    else if (selected === 'side-by-side') { draw(screen.current, 0, 0, w * .65, h); if (settings.current.cameraOn) draw(camera.current, w * .65, 0, w * .35, h); }
    else draw(screen.current, 0, 0, w, h);
    if(selected === 'board' && board.current)ctx.drawImage(board.current,0,0,w,h);
    if (settings.current.cameraOn && ['screen-camera', 'board','file'].includes(selected)) draw(camera.current, w * .73, h * .7, w * .25, h * .28);
    if(settings.current.annotations && annotationFrame.current)ctx.drawImage(annotationFrame.current,0,0,w,h);
    if(resources.current.recorder?.state==='recording'&&performance.now()-(resources.current.lastVideoFrame||0)>=30){resources.current.videoTrack?.requestFrame?.();resources.current.lastVideoFrame=performance.now();}
    if(resources.current.analyser && performance.now()-meterTick.current>120){const values=new Uint8Array(resources.current.analyser.fftSize);resources.current.analyser.getByteTimeDomainData(values);const level=Math.sqrt(values.reduce((sum,value)=>sum+((value-128)/128)**2,0)/values.length);setAudioLevel(Math.min(1,level*4));meterTick.current=performance.now();}
    if(schedule)resources.current.frame = requestAnimationFrame(()=>paint());
  }
  function connectAudio(stream){const current=resources.current;const tracks=stream.getAudioTracks().filter(track=>track.readyState==='live');if(!current.audio||!tracks.length)return;const source=current.audio.createMediaStreamSource(new MediaStream(tracks));source.connect(current.destination);source.connect(current.analyser);}
  async function shareScreen(){
    if(!navigator.mediaDevices?.getDisplayMedia)throw new Error('screen-unavailable');
    const shared=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true});
    if(!active.current){shared.getTracks().forEach(track=>track.stop());return;}
    const old=screen.current.srcObject;old?.getTracks().forEach(track=>track.stop());
    resources.current.streams.push(shared);screen.current.srcObject=shared;await screen.current.play();connectAudio(shared);setScreenActive(true);
    shared.getVideoTracks()[0].onended=()=>{if(!active.current||screen.current?.srcObject!==shared)return;shared.getTracks().forEach(track=>track.stop());screen.current.srcObject=null;setScreenActive(false);setLayout(value=>['screen','screen-camera','side-by-side'].includes(value)?'board':value);};
  }
  async function chooseLayout(value){setError('');try{if(['screen','screen-camera','side-by-side'].includes(value)&&!screenActive)await shareScreen();if(cameraOn&&value!=='screen')await toggleCamera(true);setLayout(value);}catch(cause){setError(message(cause));}}
  async function toggleCamera(enabled,strict=false){setError('');try{if(enabled&&!camera.current.srcObject?.getVideoTracks().length){const stream=await navigator.mediaDevices.getUserMedia({video:cameraId?{deviceId:{exact:cameraId}}:true,audio:false});if(!active.current){stream.getTracks().forEach(track=>track.stop());return;}resources.current.streams.push(stream);camera.current.srcObject=stream;await camera.current.play();}camera.current.srcObject?.getVideoTracks().forEach(track=>{track.enabled=enabled;});setCameraOn(enabled);if(!enabled&&layout==='camera')setLayout(screenActive?'screen':'board');if(enabled&&screenActive&&layout==='screen')setLayout('screen-camera');}catch(cause){setError(message(cause));if(strict)throw cause;}}
  async function toggleMicrophone(enabled,strict=false){setError('');try{const microphones=resources.current.streams.flatMap(stream=>stream.getAudioTracks()).filter(track=>track.getSettings().deviceId);if(enabled&&!microphones.length){const stream=await navigator.mediaDevices.getUserMedia({video:false,audio:micId?{deviceId:{exact:micId}}:true});if(!active.current){stream.getTracks().forEach(track=>track.stop());return;}resources.current.streams.push(stream);connectAudio(stream);}else microphones.forEach(track=>{track.enabled=enabled;});setMicOn(enabled);}catch(cause){setError(message(cause));if(strict)throw cause;}}
  useEffect(()=>{if(mode==='record'||mode==='setup')paint();return()=>cancelAnimationFrame(resources.current.frame);},[mode]);
  async function startDevices(record = false) {
    setError(''); setBusy(true);
    let stage='devices',output;
    try {
      if (!navigator.mediaDevices?.getUserMedia || !canvas.current?.captureStream) throw new Error('recorder-unavailable');
      const needsCamera = cameraOn && layout !== 'screen';
      if (!needsCamera && layout === 'camera') throw new Error('device-selection');
      const existingCamera = camera.current.srcObject?.getVideoTracks().some(track=>track.readyState==='live');
      const existingMic = resources.current.streams.some(stream=>stream.getAudioTracks().some(track=>track.readyState==='live'&&track.getSettings().deviceId));
      if (needsCamera && !existingCamera) await toggleCamera(true,true);
      if (micOn && !existingMic) await toggleMicrophone(true,true);
      if (!active.current) { release(); return; }
      if (['screen', 'screen-camera', 'side-by-side'].includes(layout) && !screen.current.srcObject?.active) {stage='screen';await shareScreen();}
      stage='audio';
      const hasAudio=resources.current.streams.some(stream=>stream.getAudioTracks().some(track=>track.readyState==='live'));
      if (hasAudio && !resources.current.audio) {
        const audio=new AudioContext();resources.current.audio=audio;resources.current.destination=audio.createMediaStreamDestination();resources.current.analyser=audio.createAnalyser();resources.current.analyser.fftSize=512;for(const stream of resources.current.streams){try{connectAudio(stream);}catch(cause){if(stream!==screen.current.srcObject)throw cause;setCaptureNotice(t('تعذّر إدخال صوت الشاشة. سيستمر تسجيل الصورة والرسم، مع صوت الميكروفون إن كان مفعّلًا.','Screen audio is unavailable. Video and drawings will still be recorded, with microphone audio if enabled.'));}}
      }
      if(resources.current.audio)await resources.current.audio.resume();
      setDevices(await navigator.mediaDevices.enumerateDevices());
      cancelAnimationFrame(resources.current.frame);paint();
      if (record) {
        stage='recorder';output = canvas.current.captureStream(30);
        resources.current.videoTrack=output.getVideoTracks()[0];
        resources.current.streams.push(output);
        for(const track of resources.current.destination?.stream.getAudioTracks()||[])output.addTrack(track);
        const mimeType = recordingMimeType(), chunks = [];
        const recorder = new MediaRecorder(output, mimeType ? { mimeType } : {});
        resources.current.recorder = recorder;
        let started = performance.now(), pausedAt = null, pausedTotal = 0;
        recorder.onpause = () => { pausedAt = performance.now(); };
        recorder.onresume = () => { pausedTotal += performance.now() - pausedAt; pausedAt = null; };
        recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        recorder.onerror = event => { recorder.onstop=null;setError(message(event.error)); release(); setRecording(false); };
        recorder.onstop = async () => {
          const length = ((pausedAt || performance.now()) - started - pausedTotal) / 1000;
          const blob = new Blob(chunks, { type: recorder.mimeType });
          release(); if (!active.current) return;
          setRecording(false); setBusy(true);
          try {
            const file = await saveMedia(blob, { name: `recording-${Date.now()}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`, durationSeconds: length, width: 1280, height: 720 });
            const value = { ...file, mediaId: file.id, size: formatBytes(file.sizeBytes), quality: '1280×720', encoding: blob.type };
            if (active.current) { keep(value); move('preview', value); }
          } catch (cause) { if(import.meta.env.DEV)console.error('Recording save failed:',cause);if (active.current) setError(message(cause)); }
          finally { if (active.current) setBusy(false); }
        };
        recorder.start(250);paint(false); setSeconds(0); setPaused(false); setRecording(true);
      }
    } catch (cause) {
      if(import.meta.env.DEV)console.error(`Recording setup failed (${stage}):`,cause);
      if(screen.current?.srcObject?.active){output?.getTracks().forEach(track=>track.stop());resources.current.streams=resources.current.streams.filter(stream=>stream!==output);resources.current.recorder=null;resources.current.audio?.close().catch(()=>{});resources.current.audio=null;resources.current.destination=null;resources.current.analyser=null;cancelAnimationFrame(resources.current.frame);paint();}
      else release();
      if (active.current) { setRecording(false);setError(`${message(cause)} ${t('مرحلة التعذّر:','Failed during:')} ${({devices:t('الأجهزة','devices'),screen:t('مشاركة الشاشة','screen sharing'),audio:t('تجهيز الصوت','audio setup'),recorder:t('بدء مسجل الفيديو','recorder startup')})[stage]}${import.meta.env.DEV&&cause?.name?` (${cause.name})`:''}`); }
    }
    finally { if (active.current) setBusy(false); }
  }
  function pauseRecording() {
    const recorder = resources.current.recorder;
    if (!recorder) return;
    if (recorder.state === 'recording') { recorder.pause(); setPaused(true); }
    else if (recorder.state === 'paused') { recorder.resume(); setPaused(false); }
  }
  async function analyzeVideo(blob, value) {
    const { screening: ignored, ...unscanned } = value;
    keep(unscanned);
    setScanning(true); setScanProgress({ phase: 'loading', percent: 0 });
    try {
      const screening = await screenVideoWithGemini(blob, value, { consent: true, signal: abort.current.signal, onProgress: update => { if (active.current) setScanProgress(update); } });
      const next = { ...value, screening };
      if (active.current) keep(next);
      return next;
    } finally { if (active.current) setScanning(false); }
  }
  // The AI may be wrong. Instead of deleting a flagged video, the instructor sends it to the category
  // admin, who watches it and decides before the course can be published.
  async function requestHumanReview() {
    const screening = matchingScreening(metadata);
    if (busy || screening?.status !== 'review' || screening.provider !== 'gemini') return;
    if (!metadata.backendAssetId) { keep({ ...metadata, screening: { ...metadata.screening, humanReview: 'pending' } }); return; }
    setBusy(true); setError('');
    try {
      await requestVideoHumanReview(courseId, metadata.backendAssetId, screening);
      if (active.current) keep({ ...metadata, screening: { ...metadata.screening, humanReview: 'sent' } });
    } catch (cause) { if (active.current) setError(cause?.message || t('تعذّر إرسال الفيديو للمراجعة. أعد المحاولة.', 'Could not send the video for review. Try again.')); }
    finally { if (active.current) setBusy(false); }
  }
  async function runScreening() {
    if (busy || !metadata?.mediaId) return;
    setBusy(true); setError(''); abort.current = new AbortController();
    try {
      const stored = await readMedia(metadata.mediaId);
      if (!stored) throw new Error('screening-file');
      await analyzeVideo(stored.blob, metadata);
    } catch (cause) { if (active.current && cause.name !== 'AbortError') setError(message(cause)); }
    finally { if (active.current) setBusy(false); }
  }
  async function exportVideo() {
    setError(''); setBusy(true); setProgress(0); abort.current = new AbortController();
    try {
      validateTrim(start, end, duration);
      const stored = await readMedia(metadata.mediaId);
      if (!stored) throw new Error('missing-file');
      const changed = start > .05 || end < duration - .05 || improveAudio;
      let value = metadata, outputBlob = stored.blob;
      if (changed) {
        const blob = await trimVideo(stored.blob, { start, end, duration, improveAudio, signal: abort.current.signal, onProgress: setProgress });
        outputBlob = blob;
        const file = await saveMedia(blob, { name: `edited-${Date.now()}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`, durationSeconds: end - start, width: metadata.width, height: metadata.height });
        value = { ...file, mediaId: file.id, durationSeconds: end - start, size: formatBytes(file.sizeBytes), quality: metadata.quality, encoding: blob.type, sourceVideo: metadata };
      }
      if (!active.current) return;
      keep(value);
      // Draft persistence is independent of optional AI review. Never promote browser findings to approval.
      let sourceMediaAssetId;
      const replacement = { attachmentId: flow.replaceAttachmentId || data.currentVideo?.attachmentId,
        allowed: flow.replaceVideo === true || metadata.backendAssetId === data.currentVideo?.mediaAssetId };
      if (value.sourceVideo) {
        sourceMediaAssetId = await persistVideoSource(courseId, sectionId, lessonId, value.sourceVideo, abort.current.signal, replacement);
      }
      const attachment = await uploadLessonVideo(courseId, sectionId, lessonId, outputBlob, value,
        { sourceMediaAssetId: sourceMediaAssetId || value.sourceMediaAssetId, replaceAttachmentId: replacement.allowed ? replacement.attachmentId : undefined, signal: abort.current.signal });
      let saved = { ...value, backendAssetId: attachment.mediaAssetId, attachmentId: attachment.attachmentId, sourceMediaAssetId: attachment.sourceMediaAssetId, sourceVideo: undefined };
      const flagged = matchingScreening(saved);
      if (flagged?.status === 'review' && flagged.humanReview === 'pending') {
        await requestVideoHumanReview(courseId, attachment.mediaAssetId, flagged);
        saved = { ...saved, screening: { ...saved.screening, humanReview: 'sent' } };
      }
      keep(saved);
      if (!active.current) return;
      navigate(`/instructor/courses/${courseId}/sections/${sectionId}/lessons/${lessonId}/edit`);
    } catch (cause) { if (active.current && cause.name !== 'AbortError') setError(message(cause)); }
    finally { if (active.current) setBusy(false); }
  }
  if (!workspace || !section || (lessonId !== 'new' && !lesson)) return <main className="container section"><h1>{t('لم يتم العثور على الدرس أو القسم', 'Lesson or section not found')}</h1><Link to="/instructor/courses">{t('دوراتي', 'My courses')}</Link></main>;
  const capturing = mode === 'record' || mode === 'setup';
  return <main className={`container video-workflow${capturing ? ' video-workflow-recording' : ''}${mode === 'source' ? ' video-source-page' : ''}`} dir={language === 'ar' ? 'rtl' : 'ltr'}>
    <nav aria-label={t('مسار الصفحة', 'Breadcrumb')}><Link to={`/instructor/courses/${courseId}/curriculum`}>{localized(workspace.course.title, language)}</Link><span> / {localized(section.title, language)}</span></nav>
    <h1>{titles[mode]}</h1>
    
    {error && <p className="video-error" role="alert">{error}</p>}{captureNotice&&<p role="status">{captureNotice}</p>}
    {mode === 'source' && <div className="video-options">
      <section className="video-source-card">
        <span className="video-source-icon" aria-hidden="true"><Icon name="video" size={28}/></span>
        <h2>{t('رفع فيديو', 'Upload video')}</h2>
        <p>{t('اختر فيديو جاهزًا من جهازك لإضافته إلى الدرس.', 'Choose an existing video from your device to add to the lesson.')}</p>
        <label className="video-dropzone" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); upload(event.dataTransfer.files[0]); }}>
          <strong>{t('اختر فيديو أو اسحبه هنا', 'Choose or drop a video here')}</strong>
          <span>{t('MP4 / WebM / MOV · حتى 2GB', 'MP4 / WebM / MOV · up to 2GB')}</span>
          <input aria-label={t('اختيار فيديو', 'Choose video')} type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" disabled={busy} onChange={event => { upload(event.target.files[0]); event.target.value = ''; }}/>
        </label>
      </section>
      <section className="video-source-card">
        <span className="video-source-icon" aria-hidden="true"><Icon name="camera" size={28}/></span>
        <h2>{t('تسجيل فيديو جديد', 'Record a new video')}</h2>
        <p>{t('الكاميرا أو الشاشة أو السبورة، مع صوت الميكروفون.', 'Camera, screen or whiteboard with microphone audio.')}</p>
        <div className="video-source-record-action"><button className="button" disabled={busy} onClick={() => move('record')}>{t('إعداد التسجيل', 'Recording setup')}</button></div>
      </section>
    </div>}
    {capturing && <>
      <div className="video-device-options"><label>{t('شكل الفيديو', 'Video layout')}<select value={layout} disabled={busy} onChange={event => chooseLayout(event.target.value)}>{[['camera',t('الكاميرا','Camera')],['screen',t('الشاشة','Screen')],['screen-camera',t('الشاشة مع كاميرا صغيرة في الزاوية','Screen with a small camera in the corner')],['side-by-side',t('الشاشة والكاميرا بمساحتين متجاورتين','Screen and camera in separate panels')],['board',t('السبورة البيضاء مع الكاميرا','Whiteboard and camera')],['file',t('ملف مع الكاميرا','File and camera')]].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>{t('الكاميرا', 'Camera')}<select value={cameraId} disabled={recording || busy} onChange={event => {release();setCameraId(event.target.value);paint();}}><option value="">{t('الافتراضية', 'Default')}</option>{devices.filter(device => device.kind === 'videoinput').map(device => <option value={device.deviceId} key={device.deviceId}>{device.label || t('كاميرا', 'Camera')}</option>)}</select></label><label>{t('الميكروفون', 'Microphone')}<select value={micId} disabled={recording || busy} onChange={event => {release();setMicId(event.target.value);paint();}}><option value="">{t('الافتراضي', 'Default')}</option>{devices.filter(device => device.kind === 'audioinput').map(device => <option value={device.deviceId} key={device.deviceId}>{device.label || t('ميكروفون', 'Microphone')}</option>)}</select></label>
      <label><input type="checkbox" checked={cameraOn} disabled={busy} onChange={event=>toggleCamera(event.target.checked)}/>{t('تفعيل الكاميرا','Camera enabled')}</label><label><input type="checkbox" checked={micOn} disabled={busy||(recording&&!resources.current.destination)} onChange={event=>toggleMicrophone(event.target.checked)}/>{t('تفعيل الميكروفون','Microphone enabled')}</label></div>
      <div className="video-actions"><button type="button" className="button button-outline" disabled={busy} onClick={async()=>{try{setError('');await shareScreen();const hasCamera=camera.current?.srcObject?.getVideoTracks().some(track=>track.readyState==='live'&&track.enabled);setLayout(hasCamera?'screen-camera':'screen');if(!hasCamera)setCameraOn(false);}catch(cause){setError(message(cause));}}}>{screenActive?t('تغيير الشاشة المشاركة','Change shared screen'):t('مشاركة الشاشة داخل الفيديو','Share screen inside video')}</button>{screenActive&&<button type="button" onClick={()=>{const shared=screen.current.srcObject;screen.current.srcObject=null;shared?.getTracks().forEach(track=>track.stop());setScreenActive(false);setLayout('board');}}>{t('إيقاف مشاركة الشاشة','Stop screen sharing')}</button>}<button type="button" onClick={()=>{setLayout('board');document.getElementById('recording-whiteboard')?.scrollIntoView({behavior:'smooth',block:'nearest'});}}>{t('عرض الوايت بورد','Show whiteboard')}</button></div>
      <label>{t('مستوى الصوت الفعلي','Live audio level')}<meter min="0" max="1" value={audioLevel} aria-label={t('مستوى الصوت الفعلي','Live audio level')}/></label>
      <video ref={camera} muted playsInline className="video-capture-source"/><video ref={screen} muted playsInline className="video-capture-source"/>
      <div className="video-record-workspace">
        <section className="video-live-preview" aria-label={t('معاينة الفيديو المباشرة','Live video preview')}>
          <h2>{t('شاشة العرض','Video preview')}</h2>
          {layout === 'side-by-side' && <p>{t('الشاشة في المساحة اليسرى (65٪) والكاميرا في اليمنى (35٪)، دون تداخل. فعّل الكاميرا لإظهار صورتك.','The screen occupies the left panel (65%) and the camera the right (35%), without overlap. Enable the camera to show your video.')}</p>}
          <ScreenAnnotations language={language} enabled={annotations} onEnabled={setAnnotations} onFrame={frame=>{annotationFrame.current=frame;paint(false);}}><canvas ref={canvas} width={1280} height={720} aria-label={t('معاينة التسجيل','Recording preview')}/></ScreenAnnotations>
          <p>{t('استخدم القلم أو التظليل أو النص مباشرة فوق العرض. التعليقات الظاهرة هنا تدخل في التسجيل. زر عرض السبورة يفتح مساحة بيضاء مستقلة.','Use the pen, highlighter or text directly on the preview. Visible annotations are included in the recording. Show whiteboard opens a separate white canvas.')}</p>
        </section>
        <div id="recording-whiteboard"><VideoWhiteboard sceneId={`${key}:whiteboard`} language={language} onFrame={frame=>{board.current=frame;paint(false);}}/></div>
      </div>
      <VideoPresentation storageKey={`${key}:presentation`} language={language} onFrame={frame=>{presentationFrame.current=frame;if(frame)setLayout('file');}}/>
      <p role="status">{recording ? (paused ? t('متوقف مؤقتًا', 'Paused') : t('جاري التسجيل', 'Recording')) : t('ابدأ المعاينة أو التسجيل للسماح بالوصول للأجهزة.', 'Start preview or recording to allow device access.')} {recording && ` · ${seconds} ${t('ثانية','seconds')}`}</p>
      <div className="video-actions video-record-controls">{!recording ? <><button className="button button-outline" disabled={busy} onClick={() => startDevices(false)}>{t('معاينة الأجهزة', 'Preview devices')}</button><button className="button" disabled={busy} onClick={() => startDevices(true)}>{t('بدء التسجيل', 'Start recording')}</button></> : <><button className="button button-outline" onClick={pauseRecording}>{paused ? t('متابعة التسجيل', 'Resume recording') : t('إيقاف مؤقت', 'Pause')}</button><button className="button" onClick={() => {const recorder=resources.current.recorder;if(recorder&&recorder.state!=='inactive')recorder.stop();}}>{t('إنهاء التسجيل', 'Stop recording')}</button></>}</div>
    </>}
    {['preview','edit'].includes(mode) && <>
      {media.loading ? <p role="status">{t('تحميل الفيديو…','Loading video…')}</p> : media.url ? <video ref={player} src={media.url} controls playsInline className="video-player" onError={() => setError(t('تعذّر تشغيل الفيديو. اختر ملفًا بترميز مدعوم.','Unable to play this video. Choose a supported codec.'))} onTimeUpdate={event => { if (mode === 'edit' && event.currentTarget.currentTime > end) event.currentTarget.pause(); }}/> : <section className="video-empty"><p>{t('لم يُحفظ ملف فيديو لهذا الدرس بعد.','No video file is saved for this lesson yet.')}</p><Link className="button" to={base}>{t('اختيار فيديو','Choose video')}</Link></section>}
      {metadata?.mediaId && <p className="video-file-meta">{[<bdi key="name" dir="ltr">{metadata.name}</bdi>, <bdi key="size" dir="ltr">{formatBytes(metadata.sizeBytes)}</bdi>, <span key="duration">{duration.toFixed(1)} {t('ثانية','seconds')}</span>, metadata.quality && <bdi key="quality" dir="ltr">{metadata.quality}</bdi>].filter(Boolean).flatMap((item, index) => index ? [<span key={`sep${index}`} aria-hidden="true">·</span>, item] : [item])}</p>}
      {metadata?.mediaId && <VideoScreeningPanel video={metadata} running={scanning} progress={scanProgress} disabled={busy || media.loading} onScan={runScreening} onRequestReview={requestHumanReview} onCancel={() => abort.current?.abort()} onSeek={time => { if (player.current) { player.current.currentTime = time; player.current.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }}/>}
      {mode === 'preview' ? <div className="video-actions video-preview-actions"><Link className="button button-outline" to={base}>{t('اختيار فيديو آخر','Choose another video')}</Link><button className="button" disabled={!media.url || busy} onClick={() => move('edit')}>{t('تعديل وحفظ الفيديو','Edit and save video')}</button><a className="button button-outline" href={media.url || undefined} download={metadata?.name} aria-disabled={!media.url}>{t('تنزيل نسخة','Download a copy')}</a></div> : <>
        <VideoTimeline url={media.url} videoRef={player} duration={duration} start={start} end={end} onRange={(from,to)=>{setStart(from);setEnd(to);}} disabled={busy} language={language} sizeBytes={metadata?.sizeBytes}/>
        <div className="video-device-options"><label>{t('البداية بالثواني','Start in seconds')}<input type="number" min={0} max={duration} step="0.1" value={start} disabled={busy} onChange={event => setStart(Number(event.target.value))}/></label><label>{t('النهاية بالثواني','End in seconds')}<input type="number" min={0} max={duration} step="0.1" value={end} disabled={busy} onChange={event => setEnd(Number(event.target.value))}/></label><label><input type="checkbox" checked={improveAudio} disabled={busy} onChange={event => setImproveAudio(event.target.checked)}/>{t('تسوية مستوى الصوت','Level audio')}</label></div>
        <p>{t('حفظ القص ينشئ ملفًا جديدًا، ويستغرق مدة الجزء المحدد تقريبًا. أبقِ الصفحة مفتوحة حتى يكتمل.','Saving a trim creates a new file. Keep this page open until the export finishes.')}</p>
        <div className="video-actions"><button type="button" className="button button-outline" disabled={busy} onClick={()=>move('preview')}>{t('العودة إلى المعاينة','Back to preview')}</button><button className="button button-outline" disabled={busy || !media.url} onClick={() => { try { validateTrim(start,end,duration); player.current.currentTime = start; player.current.play().catch(cause => setError(message(cause))); } catch (cause) { setError(message(cause)); } }}>{t('معاينة الجزء المحدد','Preview selected segment')}</button><button className="button" disabled={busy || !media.url} onClick={exportVideo}>{t('حفظ الفيديو للدرس','Save video to lesson')}</button>{busy && <button className="button button-outline" onClick={() => abort.current?.abort()}>{t('إلغاء التصدير','Cancel export')}</button>}</div>
      </>}
    </>}
    {busy && !scanning && <p role="status">{t('جاري المعالجة والحفظ…','Processing and saving…')} {progress > 0 && `${Math.round(progress * 100)}%`}</p>}
    {busy && !scanning && mode === 'edit' && <progress value={progress} max={1} aria-label={t('تقدّم تصدير الفيديو','Video export progress')}/>}
    {!recording && !busy && <Link className="video-back-link" to={`/instructor/courses/${courseId}/sections/${sectionId}/lessons/${lessonId}/edit`}>{t('العودة إلى الدرس','Back to lesson')}</Link>}
  </main>;
}
