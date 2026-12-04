/**
 * 以 Email 寄送評語給學生（Classroom API 不支援私人留言）。
 * 信件一經寄出無法收回，前端會先顯示預覽並要求確認。
 */

/**
 * @param {Object} meta {title, maxPoints}
 * @param {Array<{submissionId, name, email, comment, finalGrade, criteria:[{name,score,max}]}>} items
 */
function sendComments(meta, items) {
  var settings = getSettings();
  var quota = MailApp.getRemainingDailyQuota();
  if (quota < items.length) {
    throw new Error('今日寄信額度剩 ' + quota + ' 封，不足以寄出 ' + items.length + ' 封，請分批或明天再寄');
  }
  return items.map(function (it) {
    try {
      if (!it.email) throw new Error('沒有 Email');
      if (!it.comment) throw new Error('評語是空的');
      var mail = composeCommentMail(meta, it, settings);
      MailApp.sendEmail({ to: it.email, subject: mail.subject, body: mail.body, name: settings.mailSender });
      return { submissionId: it.submissionId, ok: true };
    } catch (e) {
      return { submissionId: it.submissionId, ok: false, error: e.message };
    }
  });
}

/** 也提供給前端預覽 */
function composeCommentMail(meta, it, settings) {
  settings = settings || getSettings();
  var lines = [];
  lines.push((it.name || '同學') + ' 你好：');
  lines.push('');
  lines.push('這是你的作業「' + (meta.title || '') + '」的評語：');
  lines.push('');
  lines.push(it.comment);
  if (settings.mailIncludeScores && it.finalGrade !== null && it.finalGrade !== undefined && it.finalGrade !== '') {
    lines.push('');
    lines.push('成績：' + it.finalGrade + (meta.maxPoints ? ' / ' + meta.maxPoints : ''));
    (it.criteria || []).forEach(function (c) {
      if (c.score !== null && c.score !== undefined && c.score !== '') {
        lines.push('・' + c.name + '：' + c.score + ' / ' + c.max);
      }
    });
  }
  if (settings.mailSignature) {
    lines.push('');
    lines.push(settings.mailSignature);
  }
  return { subject: '【' + (meta.title || '作業') + '】老師的評語', body: lines.join('\n') };
}
