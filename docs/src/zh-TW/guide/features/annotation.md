---
title: 劃詞留言
icon: format
order: 9
---

讀者可選取文章中的文字或程式碼，點選「寫留言」發起討論。劃詞留言也會出現在文章的留言列表，沿用相同的登入、回覆及審核設定。

<!-- more -->

## 啟用劃詞留言

此功能預設為關閉。請先更新 `@waline/client`，等文章和留言區的容器都掛載後再初始化外掛。將 `root` 指向文章內文，`el` 則指向獨立的留言區容器。

```js
import { init } from '@waline/client';
import { annotation } from '@waline/client/annotation';
import '@waline/client/style';

const waline = init({
  el: '#waline',
  serverURL: 'https://comments.example.com',
  annotation: annotation({
    root: '.article-content',
    exclude: ['.katex', '.mermaid'],
    images: false,
    display: 'badge',
    storage: 'auto',
  }),
});
```

| 選項      | 預設值    | 說明                                                                                                    |
| --------- | --------- | ------------------------------------------------------------------------------------------------------- |
| `root`    | 必填      | 文章內文的 CSS 選擇器或 `HTMLElement`。                                                                 |
| `exclude` | `[]`      | 要額外排除的 CSS 選擇器清單。外掛已略過 Waline 留言區、表單及指令碼。                                   |
| `images`  | `false`   | 設為 `true` 後，讀者可以點選不在連結內、且能唯一定位的圖片來留言。                                      |
| `display` | `'badge'` | 在選取範圍右上角以數字徽章顯示留言總數（含回覆）。設為 `'popover'` 可隱藏徽章，點選畫線處即可開啟討論。 |
| `storage` | `'auto'`  | 可選 `'auto'`、`'native'` 或 `'markdown'`，詳見下方的儲存方式。                                         |

::: warning 請僅在公開內容上啟用

送出留言時會儲存選取的原文及其前後文。以 UTF-16 碼元計算，選取範圍最多 1,000 個，前後文各最多 32 個。圖片留言會儲存完整的圖片網址和替代文字（`alt`）。留言公開後，讀者就能讀取這些資料。請用 `exclude` 排除私人內容，以及網址含有暫時性存取憑證的圖片。

:::

## 儲存方式與升級

請先升級伺服器以使用原生儲存。Waline 將錨點存放在根留言的 `anchor` 欄位。用戶端依文章路徑分頁載入錨點，因此即使尚未翻到對應的留言頁面，內文也會顯示畫線。點選畫線處時，外掛會透過 `GET /api/comment?path=/article&ids=101,102,103` 批次取得尚未載入的根留言及其可見回覆，每次最多可查詢 100 個 ID。

- **MySQL、TiDB、PostgreSQL、SQLite** 的新版初始化檔案已包含此欄位。如果現有資料庫缺少此欄位，請依實際的資料表前綴調整並執行一次 `ALTER TABLE wl_Comment ADD COLUMN anchor TEXT;`。
- **Cloudflare D1** 請使用 Wrangler 套用 `@waline/worker/migrations` 中尚未執行的遷移，包括 `0003_comment_anchor.sql`。
- **MongoDB、CloudBase、LeanCloud 和 GitHub CSV** 只需升級伺服器。

`'native'` 需要伺服器支援錨點 API。`'auto'` 優先使用原生儲存，只有在舊版伺服器成功傳回一般留言列表時，才會切換至 Markdown 相容模式。網路或資料庫錯誤不會觸發切換。

若舊版伺服器拒絕錨點請求，可將 `storage` 設為 `'markdown'`。此模式將錨點編碼至留言開頭的 Markdown 引用連結中，並分頁讀取這篇文章的所有可見留言。留言較多時會增加請求次數。升級伺服器不會自動轉換舊引用，若要找出所有舊畫線，請繼續使用 `'markdown'`。

## 閱讀與管理討論

點選畫線處或數字徽章即可查看該段原文的所有討論。使用面板頂端的輸入框就能發表新留言，不必重新選取文字。點選某則留言的「回覆」即可參與該討論。面板與文章留言區可以同時輸入，各自保留草稿。

面板開啟時仍可選取其他文字。點選「寫留言」後，面板會切換至新的選取範圍並顯示該處已有的討論。

選取範圍部分重疊時，可透過分頁切換。行動裝置上的面板會從畫面底部開啟。複製「討論連結」即可分享以 `#waline-annotation-<objectId>` 結尾的網址。

文章修改後，外掛會根據原文和前後文重新定位。若無法確定位置，留言列表中仍會保留引用。使用原生儲存時，已登入的原留言者或管理員可開啟討論，點選「重新定位」，再選取新位置並確認。

## 單頁應用程式

切換文章後，等新內文掛載完成再呼叫 `waline?.update({ path: window.location.pathname })`。若傳給 `root` 的 DOM 元素已被替換，請在同一次更新中傳入指向新元素的 `annotation` 設定。卸載留言區時呼叫 `waline?.destroy()` 清除畫線及事件監聽器。
