import { useId } from 'react';
import { usePreferences } from '../../context/PreferencesContext';
import { matchingScreening } from '../../services/videoSafetyPolicy';
export default function VideoScreeningPanel({ video, running, progress, onScan, onCancel, onSeek, onRequestReview, disabled }) {
  const { language } = usePreferences(), ar = language === 'ar', t = (a, e) => ar ? a : e;
  const checked = matchingScreening(video);
  const result = checked?.provider === 'gemini' ? checked : null;
  const hintId = useId();
  const hint = t('إذا عندك شك إن الفيديو غير ملائم، يمكنك فحصه بالذكاء الاصطناعي. يُرسل الفيديو والصوت المتاح إلى خدمة Google للتحليل؛ النتيجة إرشادية وقد تخطئ.', 'If you suspect your video is inappropriate, screen it with AI. Video and available audio are sent to Google for analysis; results are advisory and may be wrong.');
  const categories = {
    blood: t('إصابات أو مشاهد دموية محتملة', 'Possible bloody injuries or gore'),
    burn: t('حرق جسد أو إصابات حروق محتملة', 'Possible burning body or burn injuries'),
    'fire-risk': t('يد أو جسم قريب بشكل خطر من اللهب', 'Hand or body dangerously close to flames'),
    violence: t('عنف أو اعتداء محتمل', 'Possible violence or assault'),
    sexual: t('محتوى جنسي صريح محتمل', 'Possible explicit sexual content'),
    'offensive-language': t('ألفاظ مسيئة أو شتائم مكتوبة أو منطوقة', 'Offensive or abusive words, written or spoken'),
    hate: t('خطاب كراهية أو تمييز أو تحرش', 'Hate speech, discrimination or harassment'),
    dangerous: t('محتوى خطر: سلاح أو مخدرات أو إيذاء النفس', 'Dangerous content: weapons, drugs or self-harm'),
  };
  return <section className="video-screening-panel" aria-label={t('فحص محتوى الفيديو', 'Video content screening')}>
    <div className="video-screening-head"><div><h2>{t('فحص المحتوى بالذكاء الاصطناعي', 'AI content screening')}</h2><p id={hintId}>{hint}</p></div>{running ? <button type="button" className="button button-outline" onClick={onCancel}>{t('إلغاء الفحص', 'Cancel scan')}</button> : <button type="button" className="button button-outline" disabled={disabled || !video?.mediaId} aria-describedby={hintId} onClick={onScan}>{result ? t('إعادة فحص الفيديو', 'Rescan video') : t('فحص الفيديو الآن', 'Screen video now')}</button>}</div>
    <div role="status" aria-live="polite" className="video-screening-status">
      {running ? <><p>{progress?.phase === 'waking' ? t('جارٍ تشغيل خدمة الفحص… قد يستغرق ذلك دقيقة في أول طلب.', 'Starting the review service… the first request can take a minute.') : t('جارٍ فحص الفيديو بالذكاء الاصطناعي… قد يستغرق ذلك حتى دقيقتين.', 'Reviewing video with AI… this can take up to two minutes.')}</p><progress max="100" value={progress?.percent ? progress.percent : undefined} aria-label={t('تقدم الفحص', 'Screening progress')}/></> : result ? <strong>{result.status === 'review' ? t('وجد الفحص لقطات تحتاج مراجعتك (انظر الأوقات أدناه). الحفظ كمسودة لا يعني اعتماد الفيديو.', 'The scan found moments that need your review (see the times below). Saving a draft does not approve this video.') : t('لم يجد الفحص أي محتوى مقلق في الفيديو. النتيجة إرشادية وقد يخطئ الذكاء الاصطناعي، فراجع الفيديو بنفسك قبل النشر.', 'The scan found nothing concerning in this video. The result is advisory and AI can be wrong, so review the video yourself before publishing.')}</strong> : null}
    </div>
    {result?.status === 'review' && !running && onRequestReview && <div className="video-screening-human" role="status">
      {result.humanReview === 'sent' ? <p>{t('أُرسل الفيديو لمراجعة أدمن التصنيف. يمكنك متابعة الدورة وإرسالها للمراجعة، ولن يُنشر الفيديو حتى يشاهده الأدمن ويتأكد أنه سليم.', 'The video was sent to the category admin. You can continue and submit the course; it will not be published until the admin watches it and confirms it is fine.')}</p>
      : result.humanReview === 'pending' ? <p>{t('سيُرسل الفيديو لمراجعة أدمن التصنيف تلقائيًا عند حفظه في الدرس.', 'The video will be sent to the category admin automatically when you save it to the lesson.')}</p>
      : <><p>{t('إذا كنت متأكدًا أن الفيديو سليم وأن الذكاء الاصطناعي أخطأ، لا داعي لحذفه: أرسله لأدمن التصنيف ليشاهده ويقرّر. لن يُنشر قبل موافقته.', 'If you are sure the video is fine and the AI is wrong, you do not have to delete it: send it to the category admin to watch and decide. It will not be published before they approve it.')}</p>
        <button type="button" className="button" disabled={disabled} onClick={onRequestReview}>{t('أرسل الفيديو لمراجعة الأدمن', 'Send the video for admin review')}</button></>}
    </div>}
    {result?.findings?.length > 0 && <><ul>{result.findings.map((finding, index) => <li key={index}><button type="button" className="text-button" onClick={() => onSeek(finding.time)}>{finding.time.toFixed(1)} {t('ثانية', 'seconds')}</button> · {finding.uncertain ? t('نتيجة غير واضحة', 'Uncertain result') : categories[finding.category] || t('يحتاج مراجعة', 'Needs review')} · {ar ? finding.reasonAr : finding.reasonEn}</li>)}</ul></>}
  </section>;
}
