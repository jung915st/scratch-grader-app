# Scratch 線上評分（Google Apps Script 網頁應用程式）

在瀏覽器中完成 Scratch 作業的建立、收件、AI 評分、成績回寫與評語寄送。

- **建立作業**：同一份作業一次建立到多個 Classroom 班級，可附上評分標準。
- **讀取作品**：自動列出學生繳交的 .sb3（直接對應學生，不用比對檔名），也可拖放本機檔案。
- **AI 評分**：程式先擷取積木特徵與虛擬碼，再交給 Gemini 依量表逐項給分並寫評語；老師可在表格中修改。
- **貓咪盃評分規準**：內建 116 年貓咪盃 4 組評分規準（說明文件 15％＋作品 85％，含各等級分數區間），不含口頭報告分數。建立作業時可選擇同時在 Classroom 建立評分量表（需學校帳號有授權，預設不勾）。
- **程式說明文件評分**：讀取學生一併繳交的 .docx、.odt（或 Google 文件），依競賽範本（國小遊戲組、國小動畫組）檢查各欄是否填寫、流程圖、是否照抄【範例】，再與作品一起交給 Gemini 評分、寫評語。
- **評分紀錄**：自動在雲端硬碟建立「Scratch 線上評分紀錄」試算表，每份作業一個工作表。
- **成績回寫**：寫入草稿成績，或寫入正式成績並發還。
- **評語寄送**：以 Email 寄到學生的學校信箱（Classroom API 不支援私人留言）。

## 重要限制

| 項目 | 說明 |
| --- | --- |
| 成績回寫 | Classroom API 只允許**由本 App 建立的作業**寫入成績與發還。在 Classroom 網頁手動建立的作業，只能讀取作品、評分與記錄。 |
| 私人留言 | API 沒有留言功能，評語改以 Email 寄送。 |
| 量表分數 | Classroom 內建評分量表的各項分數 API 只能讀不能寫，App 只寫入總分；各項分數記錄在試算表與信件中。 |
| Cloud 專案 | 建立作業後**不要更換**本指令碼的 Google Cloud 專案（專案設定 → Google Cloud Platform 專案）。換了之後，舊作業會失去寫入成績的權限。 |
| AI 判斷 | AI 只能看積木結構，不會實際執行作品。成績預設先寫草稿，請老師確認後再發還。 |
| 說明文件格式 | 支援 .docx、.odt 與 Google 文件；舊版 .doc、.pdf 無法讀取（會在「詳細」顯示原因，文件準則請老師自行評分）。圖片支援 PNG／JPG／GIF／WebP，每份最多附 6 張給 AI。 |

## 安裝（約 10 分鐘）

### 方法一：在網頁編輯器手動建立

1. 以**學校帳號**開啟 <https://script.google.com>，按「新專案」，命名為「Scratch 線上評分」。
2. 左側「專案設定」⚙ → 勾選「在編輯器中顯示『appsscript.json』資訊清單檔案」。
3. 回到「編輯器」，把本資料夾的檔案逐一建立並貼上內容：

   | 類型 | 檔名（編輯器中輸入的名稱） | 來源檔 |
   | --- | --- | --- |
   | 資訊清單 | appsscript.json | `appsscript.json`（整個取代） |
   | 指令碼 | Code、Settings、Features、Docs、Presets、Gemini、Classroom、Records、Mail | 對應的 `.gs` 檔 |
   | HTML | index、styles、app.js | `index.html`、`styles.html`、`app.js.html` |

   預設的 `程式碼.gs` 可刪除或改名為 Code。
4. 右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」
   - 執行身分：**我**
   - 誰可以存取：**只有我自己**
5. 按「部署」並依畫面授權（Classroom、雲端硬碟、試算表、寄信、連線到外部服務）。
6. 開啟部署後的網址，建議加入書籤。

### 方法二：在 obsv01 用 clasp 部署（與 GAS-admin-sdk 其他工具相同流程）

clasp 不裝在主機上，透過 `/opt/stacks/netmon/tools/clasp.sh` 在一次性容器內執行，登入憑證在 `~/.clasp-home/`。

```bash
git clone https://github.com/jung915st/scratch-grader-app.git
cd scratch-grader-app/gas
cp .clasp.json.example .clasp.json        # 填入 Apps Script 專案的指令碼 ID（專案設定頁可看到）
CLASP_WORKDIR="$PWD" /opt/stacks/netmon/tools/clasp.sh list-deployments
echo '<網頁應用程式的部署 ID>' > .deployment-id
```

```
修改程式 → node test/run-tests.js → git commit / push 到 GitHub
obsv01:  tools/deploy.sh            拉取、跑測試、列出將上傳的檔案
obsv01:  tools/deploy.sh --push     上傳到 Apps Script（「測試部署」網址立即生效）
obsv01:  tools/deploy.sh --deploy   上傳並把網頁部署更新到新版本（網址不變）
```

- `.clasp.json`（含指令碼 ID）與 `.deployment-id`（網頁部署 ID）不進版控。
- `clasp push` 會讓線上專案與本資料夾一致；在線上編輯器直接改的內容要先 `clasp pull` 回來提交，否則會被覆蓋。
- 網頁應用程式服務的是固定版本，只 `--push` 時正式網址看到的仍是舊版，要 `--deploy` 才會更新。

## 第一次使用

1. 到 <https://aistudio.google.com/apikey> 以個人或學校帳號建立 Gemini API 金鑰。處理學生作品建議綁定付費方案；免費方案的資料可能被 Google 用於改進產品。
2. 開啟 App →「設定」→ 貼上金鑰 → 儲存。之後模型清單會自動載入，從下拉選單挑選模型（預設 `gemini-3.6-flash`）再按一次「儲存設定」。
3. 按「連線檢查」。若 Classroom 顯示「學校網域尚未允許 Classroom API」，請學校 Google 管理員在管理控制台開啟 Classroom 資料存取權限。
4. 建議先在測試班用「建立作業」→「先存成草稿」確認可以建立。

## 日常流程

1. **建立作業**：勾選班級、填標題與截止時間、編輯量表 → 建立（可先存草稿，再到 Classroom 發布）。
2. **評分**：選班級與作業 →「全選」或「選未評分」→「AI 評分」。App 會同時處理 3 位學生並顯示進度。
3. **檢查**：在表格中修改各項分數、最終成績與評語；按「詳細」看 AI 的理由與積木摘要。
4. **儲存到試算表**：AI 評分完成時會自動儲存，修改後可再按一次。
5. **寫入 Classroom 成績**：先選「只寫入草稿成績」，到 Classroom 檢查後，再選「寫入正式成績並發還」。
6. **寄送評語**：預覽第一封信後確認寄出。寄信額度依學校帳號而定，「連線檢查」會顯示今日剩餘額度。

## 貓咪盃評分規準與 Classroom 評分量表

- 量表編輯器下方的「載入貓咪盃評分規準…」：
  - **完整量表**：國小動畫、國小遊戲、國中生活、國中 AI 智慧生活 4 組，依 116 年公告版規準（0904），說明文件 15 分＋作品 85 分。
  - **只加入說明文件項目**：保留自己的作品準則，只加入該組的說明文件準則（15 分）。
- 每個準則都帶有「極優／優／良／尚可／待加強／未填寫」等級與分數區間，AI 評分會依等級給分。改了滿分後等級區間不再套用（可按「移除等級」）。
- 「建立作業」勾選「同時在 Classroom 作業上建立評分量表」時，會用 Classroom API 建立量表，各等級分數取區間上限（例如極優 25–30 → 30）。已用 App 建立的作業，在評分頁按「建立到 Classroom」也可以補建。
- Classroom API 建立量表需要學校帳號有 Education Plus 或 Teaching and Learning 授權，目前學校帳號未授權，所以這個勾選框預設不勾；被拒時作業仍會建立，畫面會顯示原因。此時可以在 Classroom 網頁手動建立一次量表，之後用「重複使用評分量表」套用到其他作業（包含網頁建立的作業）。
- 規準 PDF 與公告網頁用詞不同處採網頁用詞：國小遊戲組「互動操作性」（PDF 為互動平衡性）、國中生活組「程式設計與流程」（PDF 為程序設計與流程）。
- 作品準則中的美術、音效、AI 辨識穩定度等，AI 只能從積木推測，請老師實際執行作品後調整。

## 程式說明文件評分

1. 評分量表載入貓咪盃規準（或「只加入說明文件項目」），「評分對象」為「說明文件」的準則就會讀取學生的說明文件。也可以把任何準則的評分對象改成說明文件。
2. 學生繳交的 .sb3 與 .docx／.odt 會自動分別對應到「程式」與「文件」欄；附件不只一個時可用下拉選單改選。本機檔案可一起拖放，檔名含學生姓名就會對應。
3. 按「AI 評分」後，「詳細」會列出說明文件檢查結果（組別、題目、各欄是否填寫、任務與規則數、流程圖、未填底線、字數、與【範例】相似度），試算表也會多一欄「說明文件檢查」。
4. 沒有繳交說明文件的學生，文件準則為 0 分；只交說明文件沒交 .sb3 的，程式準則為 0 分。
5. 送給 Gemini 前會把文件文字中出現的該生姓名換成「○○」。文件中其他人名（例如組員）與圖片（流程圖、截圖）內的文字不會遮蔽，圖片會原樣送出。

建議在作業說明中提醒學生：「請上傳 .sb3 作品檔，以及用範本填寫的程式說明文件（.docx 或 .odt）」，並把上方表格填好、不要改寫【範例】。

## 給其他老師使用

其他老師請在 Apps Script 專案「總覽」頁按「建立副本」，用自己的帳號部署並設定自己的 Gemini 金鑰。設定與評分紀錄存在各自的帳號中，不會互相影響；每份副本只能寫回自己建立的作業成績。

## 檔案說明

| 檔案 | 內容 |
| --- | --- |
| `Code.gs` | 網頁入口、單一學生的分析與評分 |
| `Features.gs` | .sb3 積木特徵擷取與虛擬碼（純 JS，可用 `node tools/test_features.js` 測試） |
| `Docs.gs` | 程式說明文件（.docx／.odt）讀取與範本欄位檢查（純 JS，可用 `node tools/test_doc.js` 測試） |
| `Presets.gs` | 貓咪盃評分規準預設量表、轉換成 Classroom 評分量表格式 |
| `Gemini.gs` | Gemini API 呼叫、提示詞、結果整理 |
| `Classroom.gs` | 班級、作業、繳交、成績回寫與發還 |
| `Records.gs` | 評分紀錄試算表 |
| `Mail.gs` | 評語信件 |
| `Settings.gs` | 個人設定（使用者屬性） |
| `index.html`、`styles.html`、`app.js.html` | Vue 3 前端 |

## 本機開發

```bash
# 檢查積木分析（先把 .sb3 解壓出 project.json）
unzip -o 作品.sb3 project.json -d /tmp/sb3
node tools/test_features.js /tmp/sb3/project.json          # 特徵
node tools/test_features.js /tmp/sb3/project.json --text   # 給 AI 的虛擬碼

# 檢查說明文件分析（--text 看全文、--prompt 看給 AI 的內容、--example 把範本的【範例】當作學生作品）
node tools/test_doc.js 程式說明文件.docx
node tools/test_doc.js 程式說明文件.docx --example --prompt

# 後端測試（模擬 Apps Script 服務）
node gas/test/run-tests.js

# 以假資料預覽前端（需要 vue.global.prod.js）
npm pack vue@3.5.47 && tar xzf vue-3.5.47.tgz
node tools/preview.js package/dist/vue.global.prod.js /tmp/preview.html
```
