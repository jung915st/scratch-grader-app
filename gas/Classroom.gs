/**
 * Google Classroom 進階服務包裝。
 *
 * 重要限制：Classroom API 只允許「建立該作業的同一個 Cloud 專案」修改成績與發還。
 * 由本 App 建立的作業 associatedWithDeveloper = true，才能寫回成績；
 * 在 Classroom 網頁上手動建立的作業只能讀取繳交檔案。
 */

function listCourses() {
  var out = [], token;
  do {
    var res = Classroom.Courses.list({ teacherId: 'me', courseStates: ['ACTIVE'], pageSize: 100, pageToken: token });
    (res.courses || []).forEach(function (c) {
      out.push({ id: c.id, name: c.name, section: c.section || '', link: c.alternateLink });
    });
    token = res.nextPageToken;
  } while (token);
  out.sort(function (a, b) { return a.name.localeCompare(b.name, 'zh-Hant'); });
  return out;
}

function listCourseWork(courseId) {
  var out = [], token;
  do {
    var res = Classroom.Courses.CourseWork.list(courseId, {
      courseWorkStates: ['PUBLISHED', 'DRAFT'],
      orderBy: 'updateTime desc',
      pageSize: 100,
      pageToken: token
    });
    (res.courseWork || []).forEach(function (w) {
      out.push({
        id: w.id,
        title: w.title,
        description: w.description || '',
        state: w.state,
        maxPoints: w.maxPoints || 0,
        due: formatDue_(w.dueDate, w.dueTime),
        link: w.alternateLink,
        byApp: !!w.associatedWithDeveloper
      });
    });
    token = res.nextPageToken;
  } while (token);
  return out;
}

/**
 * 一次在多個班級建立同一份作業。
 * @param {Object} spec {courseIds[], title, description, maxPoints, dueDate:'YYYY-MM-DD', dueTime:'HH:MM',
 *                       publish:boolean, rubric, rubricInDescription:boolean, classroomRubric:boolean, links:[url]}
 */
function createCourseWork(spec) {
  if (!spec.title) throw new Error('請輸入作業標題');
  if (!spec.courseIds || !spec.courseIds.length) throw new Error('請至少選擇一個班級');
  if (spec.rubric) validateRubric_(spec.rubric);

  var description = spec.description || '';
  if (spec.rubric && spec.rubricInDescription) {
    description += (description ? '\n\n' : '') + '【評分標準】\n' + spec.rubric.criteria.map(function (c, i) {
      return (i + 1) + '. ' + (c.target === 'doc' ? '［說明文件］' : '') + c.name + '（' + c.max + ' 分）' + (c.description ? '：' + c.description : '');
    }).join('\n');
  }

  var resource = {
    title: spec.title,
    description: description,
    workType: 'ASSIGNMENT',
    state: spec.publish ? 'PUBLISHED' : 'DRAFT',
    maxPoints: Number(spec.maxPoints) || 100
  };
  if (spec.dueDate) {
    var due = toUtcDue_(spec.dueDate, spec.dueTime || '23:59');
    resource.dueDate = due.dueDate;
    resource.dueTime = due.dueTime;
  }
  var links = (spec.links || []).filter(function (u) { return /^https?:\/\//.test(u); });
  if (links.length) {
    resource.materials = links.map(function (u) { return { link: { url: u } }; });
  }

  var courses = listCourses();
  var nameOf = {};
  courses.forEach(function (c) { nameOf[c.id] = c.name; });

  return spec.courseIds.map(function (courseId) {
    try {
      var w = Classroom.Courses.CourseWork.create(resource, courseId);
      var cfg = {
        courseId: courseId,
        courseName: nameOf[courseId] || courseId,
        courseWorkId: w.id,
        title: w.title,
        maxPoints: w.maxPoints || resource.maxPoints,
        rubric: spec.rubric || null
      };
      saveAssignmentConfig(cfg);
      var out = { courseId: courseId, courseName: cfg.courseName, ok: true, id: w.id, link: w.alternateLink, state: w.state };
      if (spec.rubric && spec.classroomRubric) {
        try {
          createClassroomRubric(courseId, w.id, spec.rubric);
          out.rubric = 'ok';
        } catch (e2) {
          out.rubric = 'failed';
          out.rubricError = e2.message;
        }
      }
      return out;
    } catch (e) {
      return { courseId: courseId, courseName: nameOf[courseId] || courseId, ok: false, error: friendlyError_(e) };
    }
  });
}

/**
 * 學生名單 + 繳交狀態 + 附件。
 */
function listSubmissions(courseId, courseWorkId) {
  var roster = {};
  var token;
  do {
    var r = Classroom.Courses.Students.list(courseId, { pageSize: 100, pageToken: token });
    (r.students || []).forEach(function (s) {
      roster[s.userId] = {
        name: (s.profile && s.profile.name && s.profile.name.fullName) || s.userId,
        email: (s.profile && s.profile.emailAddress) || ''
      };
    });
    token = r.nextPageToken;
  } while (token);

  var out = [];
  token = undefined;
  do {
    var res = Classroom.Courses.CourseWork.StudentSubmissions.list(courseId, courseWorkId, { pageSize: 100, pageToken: token });
    (res.studentSubmissions || []).forEach(function (sub) {
      var who = roster[sub.userId] || { name: sub.userId, email: '' };
      var atts = (sub.assignmentSubmission && sub.assignmentSubmission.attachments) || [];
      var files = atts.filter(function (a) { return a.driveFile; }).map(function (a) {
        var title = a.driveFile.title || '', link = a.driveFile.alternateLink || '';
        return { id: a.driveFile.id, title: title, link: link, kind: attachmentKind_(title, link) };
      });
      // .sb3 檔排前面，其次是說明文件
      var rank = { sb3: 0, doc: 1, other: 2 };
      files.sort(function (a, b) { return rank[a.kind] - rank[b.kind]; });
      out.push({
        submissionId: sub.id,
        userId: sub.userId,
        name: who.name,
        email: who.email,
        state: sub.state,
        late: !!sub.late,
        draftGrade: sub.draftGrade === undefined ? null : sub.draftGrade,
        assignedGrade: sub.assignedGrade === undefined ? null : sub.assignedGrade,
        files: files,
        link: sub.alternateLink || ''
      });
    });
    token = res.nextPageToken;
  } while (token);

  out.sort(function (a, b) { return a.name.localeCompare(b.name, 'zh-Hant', { numeric: true }); });
  return out;
}

/**
 * 寫入成績。
 * @param {Array<{submissionId:string, grade:number}>} items
 * @param {Object} opt {assign:boolean 同時寫入正式成績, giveBack:boolean 寫入後發還}
 */
function writeGrades(courseId, courseWorkId, items, opt) {
  opt = opt || {};
  return items.map(function (it) {
    try {
      var grade = Number(it.grade);
      if (!isFinite(grade)) throw new Error('成績不是數字');
      var resource = { draftGrade: grade };
      var mask = ['draftGrade'];
      if (opt.assign) { resource.assignedGrade = grade; mask.push('assignedGrade'); }
      Classroom.Courses.CourseWork.StudentSubmissions.patch(resource, courseId, courseWorkId, it.submissionId, {
        updateMask: mask.join(',')
      });
      if (opt.giveBack) returnSubmission_(courseId, courseWorkId, it.submissionId);
      return { submissionId: it.submissionId, ok: true };
    } catch (e) {
      return { submissionId: it.submissionId, ok: false, error: friendlyError_(e) };
    }
  });
}

function returnSubmission_(courseId, courseWorkId, id) {
  var api = Classroom.Courses.CourseWork.StudentSubmissions;
  try {
    api['return']({}, courseId, courseWorkId, id);
  } catch (e) {
    // 部分版本的進階服務不需要 request body
    if (/argument|parameter/i.test(e.message)) api['return'](courseId, courseWorkId, id);
    else throw e;
  }
}

/**
 * 在 Classroom 作業上建立評分量表（只限本 App 建立的作業）。
 * 先用正式版 API；若因授權被拒，再以 Preview 版本重試（Preview 版放寬了授權限制，
 * 但需要 Apps Script 的 Cloud 專案已加入 Google Workspace Developer Preview Program）。
 */
function createClassroomRubric(courseId, courseWorkId, rubric) {
  validateRubric_(rubric);
  var url = 'https://classroom.googleapis.com/v1/courses/' + encodeURIComponent(courseId) +
    '/courseWork/' + encodeURIComponent(courseWorkId) + '/rubrics';
  var payload = JSON.stringify({ criteria: toClassroomCriteria_(rubric) });
  var errors = [];
  var versions = ['', 'V1_20260316_PREVIEW'];
  for (var i = 0; i < versions.length; i++) {
    var res = UrlFetchApp.fetch(url + (versions[i] ? '?previewVersion=' + versions[i] : ''), {
      method: 'post',
      contentType: 'application/json',
      headers: versions[i]
        ? { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-Visibilities': 'DEVELOPER_PREVIEW' }
        : { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      payload: payload,
      muteHttpExceptions: true
    });
    var code = res.getResponseCode();
    if (code === 200) return { ok: true, id: JSON.parse(res.getContentText()).id };
    errors.push('HTTP ' + code + '：' + compactApiError_(res.getContentText()));
    if (code !== 403) break;
  }
  // 以正式版的錯誤為準；Preview 版在專案未加入 Developer Preview Program 時會回「Method not found」
  var msg = rubricError_(errors[0]);
  if (errors.length > 1) msg += '（Preview 版重試：' + (/Method not found/i.test(errors[1]) ? '專案未加入 Developer Preview Program，無法使用' : errors[1]) + '）';
  throw new Error(msg);
}

/** Google API 錯誤 JSON → 「狀態 訊息」 */
function compactApiError_(text) {
  try {
    var e = JSON.parse(text).error;
    if (e) return [e.status, e.message].filter(Boolean).join(' ');
  } catch (x) { /* 不是 JSON */ }
  return String(text).slice(0, 300);
}

function rubricError_(msg) {
  if (/already|ALREADY_EXISTS/i.test(msg)) return '這份作業已經有評分量表了';
  if (/Method not found/i.test(msg)) {
    return 'Classroom 評分量表 API 對這個 Apps Script 專案不開放（' + msg + '）。請在 Classroom 網頁手動建立一次量表，之後用「重複使用評分量表」套用到其他作業';
  }
  if (/ProjectPermissionDenied|Developer Console project|OAuth client/i.test(msg)) {
    return '只能為本 App 建立的作業新增評分量表（' + msg + '）';
  }
  if (/HTTP 403/.test(msg)) {
    return '學校帳號沒有用 API 建立評分量表的權限（可能需要 Education Plus 或 Teaching and Learning 授權）。' +
      '可以在 Classroom 網頁手動建立一次，之後用「重複使用評分量表」套用到其他作業。原始訊息：' + msg;
  }
  return '建立評分量表失敗：' + msg;
}

/* ---------- 工具 ---------- */

function tzOffset_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'XXX'); // 例如 +08:00
}

/** 本地日期時間 → Classroom 要求的 UTC dueDate / dueTime */
function toUtcDue_(date, time) {
  var d = new Date(date + 'T' + time + ':00' + tzOffset_());
  if (isNaN(d.getTime())) throw new Error('截止日期格式錯誤：' + date + ' ' + time);
  return {
    dueDate: { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() },
    dueTime: { hours: d.getUTCHours(), minutes: d.getUTCMinutes() }
  };
}

function formatDue_(dueDate, dueTime) {
  if (!dueDate) return '';
  var d = new Date(Date.UTC(dueDate.year, dueDate.month - 1, dueDate.day,
    (dueTime && dueTime.hours) || 0, (dueTime && dueTime.minutes) || 0));
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
}
