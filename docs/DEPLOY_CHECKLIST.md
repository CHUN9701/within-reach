# 部署與驗收步驟

對應開發企劃書第 9 節 Phase 1 Stage 6。**依序執行，不要跳步。**

目前只部署**前端**，且必須是 mock 模式。API 與資料庫尚未上雲，理由見
[第 0 節](#0-為什麼現在只部署前端)。

---

## 0. 為什麼現在只部署前端

| 元件 | 可否部署 | 原因 |
| --- | --- | --- |
| 前端 | ✅ | mock 資料完全自足，不依賴任何外部服務 |
| API | ❌ | `user_id` 由呼叫端傳入，等於任何人可冒充任何使用者（`api/src/db.ts` 結尾 TODO）。部署等於把這個洞公開 |
| 資料庫 | ❌ | Supabase 上的 RLS 與 `auth.uid()` 從未驗證過；級距數值尚未填 |

順序是：**前端（mock）→ Supabase → API → 前端切 API 模式**。

---

## 1. 部署前必須完成（阻塞項）

全部打勾才能進第 2 節。這些是**上線後才發現會很貴**的項目。

- [ ] **`index.html` 的 `<title>` 不含「認證」** —— 這是搜尋結果與分頁標題，
      是全站最公開的一行字。企劃書 1.1 節明訂系統不對外宣稱提供無障礙認證
- [ ] **`src/constants/copy.ts` 不含「認證」「合格」「檢測」「實測」「最安全」**
      等措辭 —— 特別注意 `WIDGET` 區塊，`FloatingWidget` 設計上要嵌在**飯店官網**，
      是曝光面最大的元件
- [ ] **`npm run build` 在本機通過**（含 `tsc`）—— Vercel 的 build 失敗多半本機就會出現
- [ ] **`robots.txt` 與 `vercel.json` 的 `X-Robots-Tag` 都在** —— 法規門檻值
      核對完成前不得被索引
- [ ] 要部署的 commit 已合併進 `main`

驗證措辭用：

```bash
grep -rn "認證\|合格\|檢測\|實測\|最安全" src/constants/copy.ts index.html
```

命中的每一處都要確認是**陳述禁令或免責聲明**（可接受），而非**對外宣稱**（不可接受）。

---

## 2. Vercel 專案設定

建置設定已寫在 `vercel.json`，**不要在 Dashboard 重複設定** —— 兩邊不一致時很難查。
只需確認 Dashboard 上這幾項：

| 欄位 | 應為 | 備註 |
| --- | --- | --- |
| Project Name | `within-reach` | 別用 repo 名 —— 「safety check」比中文的「實測」宣稱得更重，而網址是顧客最先看到的東西 |
| Root Directory | `./` | ⚠️ 別選到 `api/`。這一項 `vercel.json` 管不到，**只能在 Dashboard 設** |
| Production Branch | `main` | |
| Framework / Build / Output | 由 `vercel.json` 決定 | Vite / `npm run build` / `dist`。檔案的設定會覆蓋 Dashboard |

### ⛔ 只用 Git Integration 部署，不要用 CLI

**專案已接上 GitHub Git Integration，push 到 `main` 就會自動部署。
不要再執行 `npx vercel --prod`。**

理由是實際發生過的事故：專案最初是用 `vercel link` 建立的（`.vercel/project.json`
就是那個產物），那種連結只讓本機目錄知道要部署到哪個專案，**不會讓 GitHub 的
push 觸發部署**。於是出現：

- `main` 合併了索引封鎖與文案修正，線上卻毫無變化
- 更早之前，線上 bundle 的 hash 變了但 `main` 沒動 —— 因為有人從本機工作目錄
  手動部署，**部署的是那個目錄當下的內容**

後者才是真正危險的：誰在哪個目錄、哪個分支、有沒有未提交的改動，都會直接上線，
而且**線上跑的東西無法從 git 追溯**。

若真的必須手動部署（例如 Git Integration 暫時故障），一定要先：

```powershell
git checkout main && git pull    # 確認部署的是 main 而非當下目錄
```

### Dashboard 出現「Configuration Settings … differ」時

意思是「線上這個部署是用與現在專案設定不同的組態建出來的」，屬資訊性提示，
不會擋住任何東西，下一次部署就會消失。

⚠️ **不要用舊部署的 Redeploy 按鈕去消除它** —— 那會重建那一個舊 commit，
可能沿用舊組態，部署的還是舊程式碼。正確做法是讓 Git Integration 從最新的
`main` 建一次新的。

### ⛔ 環境變數：一個都不要設

**絕對不要設 `VITE_USE_API=true`。** 設了之後網站會直接顯示「無法載入資料 —
無法連線到 API」，因為 API 還沒部署。不設就是 mock 模式，demo 永遠打得開 ——
這正是 `src/hooks/useCurrentHotel.ts` 把它做成 opt-in 的理由。

⚠️ 任何 `VITE_` 開頭的變數都會被打包進**公開的** bundle。Supabase 的 anon key
放得（設計上就是公開，靠 RLS 保護），**`service_role` key 絕對不行**（它繞過所有 RLS）。

### 存取控制

repo 目前是 private，Vercel 需要在 GitHub 授權存取。

法規門檻值核對完成前，建議**只用 Preview 網址、不 promote 到 Production**，
或開啟 Deployment Protection。

---

## 3. 部署後驗收

按順序做，**任何一項失敗就回第 5 節回滾**，不要「先上著再說」。

### 3.0 ⚠️ 先確認新的建置真的上線了

**Dashboard 顯示部署成功不算數。** bundle 檔名帶內容雜湊，沒變就代表你看到的
還是舊的那份：

```powershell
curl.exe -s https://within-reach-phi.vercel.app | Select-String "assets/index-"
```

把 hash 與部署前記下的比對。相同 → 部署沒有真的生效，先查原因再往下驗收，
否則後面每一項都是在驗舊版本。

實際踩過：`main` 已合併索引封鎖與文案修正，但線上 hash 完全沒變，
原因是專案當時還沒接 Git Integration（見第 2 節）。

### 3.1 建置

- [ ] Vercel build log 顯示 `tsc` 無錯誤、`vite build` 成功
- [ ] 產物大小與本機相近（約 `dist/assets/*.js` 210 kB、gzip 68 kB）。
      差距過大代表打包到了不該打包的東西

### 3.2 文案（法規風險，最優先）

- [ ] 瀏覽器**分頁標題**為 `WITHIN REACH｜飯店可及性空間資訊平台`
      —— 不是「AI 空間安全實測｜無障礙空間認證入口」
- [ ] 右下角**浮動元件**的標題不是「AI 空間安全實測」
- [ ] 顯示法規門檻數值的地方沒有「判定為安全」這類安全判定措辭
- [ ] **免責聲明確實顯示在畫面上**

措辭與免責聲明都要對 bundle 實測，不能只在畫面上目視 —— 元件沒 import 的常數
會被 tree-shake 掉，畫面上看不出差別：

```powershell
$u = 'https://within-reach-phi.vercel.app'
$js = [regex]::Match((curl.exe -s $u), 'src="(/assets/[^"]+\.js)"').Groups[1].Value
$b  = curl.exe -s "$u$js"
$b | Select-String "AI 空間安全實測|最安全|判定為安全|一鍵檢測|高低差檢測"  # 要搜不到
$b | Select-String "非官方無障礙認證"                                        # 要搜得到
```

⚠️ **最後一項是這份清單裡最容易被誤判完成的。** 免責聲明的文案常數存在了很久，
卻沒有任何元件 import 它，整塊被 tree-shake，線上一個字都沒有——而全隊都以為
那塊已經有了，甚至有一個 commit 叫「完整實作免責聲明」而內容只有文案常數。
**看 bundle，不要看 commit 訊息。**

### 3.3 功能

- [ ] 首頁正常顯示 10 間飯店 —— **不是**「無法載入資料」的錯誤畫面
      （出現錯誤畫面 = 有人設了 `VITE_USE_API=true`）
- [ ] 點選左欄縮圖可切換照片，熱點可點開數據卡
- [ ] 三種 `source` 的視覺差異都看得到（實線／虛線／淡化）
- [ ] `unverified` 的項目**不顯示數值**（沒有可信來源就不以推測值填充）

### 3.4 索引封鎖

- [ ] `https://<你的網址>/robots.txt` 回傳 `Disallow: /`
- [ ] 回應標頭含 `X-Robots-Tag: noindex, nofollow`

```bash
curl -sI https://<你的網址>/ | findstr /i "x-robots-tag"
curl -s  https://<你的網址>/robots.txt
```

### 3.5 無障礙（這是無障礙產品，這節不可跳過）

- [ ] 鍵盤 Tab 可走完主要流程，focus 外框看得見
- [ ] 手機寬度（< 768px）版面不橫向溢出
- [ ] 判定狀態在**灰階**下仍可分辨（三重編碼：明度／圖示／線型，不依賴色相）

---

## 4. 部署紀錄

每次 production 部署補一列。出事時要能立刻知道回滾目標。

| 日期 | Commit | 網址 | 部署者 | 備註 |
| --- | --- | --- | --- | --- |
| | | | | |

---

## 5. 回滾

Vercel Dashboard → Deployments → 選上一個正常的部署 → **Promote to Production**。
不需要動 git，也不需要重新 build。

文案類問題（措辭違規）**優先回滾再修**，不要留在線上邊改 —— 那些字被截圖或被
搜尋引擎抓走就收不回來了。
