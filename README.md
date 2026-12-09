# 品牌声明证据台

合成网点指标的内部审校与公开声明档案，全部数据、企业示例与岗位为本机演示，无外部服务。
使用 Node.js 22.23.4、Rollup 3.29.5、Playwright Core 1.56.0。

- `npm start` 打开 http://127.0.0.1:4173，公开目录可服务端读取，编辑工作台位于 /office。各页面可加 `?mode=full` 比较整包。
- `npm test` 执行来源、统计、审校、SQLite 事务、HTTP 测试。
- `npm run build` 生成实际分包、整包及清单。
- `npm run acceptance` 启动实际 Chromium 1194 进行冷缓存 412 像素、720 Kib/s下行下的完整更正与发稿办理。可用 CHROMIUM_EXECUTABLE 指定预装浏览器路径。

数据库默认 var/evidence.sqlite，可通过 EVIDENCE_DB 指定。一个工作区使用一个数据库。模拟角色 LIN 收录，YAN 编辑，ZHOU 审校，LU 刊发，仅用于本地演示。

每个网点、指标和月份是一条来源序列。新修订不删除旧版，迟来旧版不会取代当前。每期的比率按实际总分子与总分母计算，空样本与未提交分开。两期必须按相同网点比较，零总样本或者任一期有缺项时禁止送审。比例四舍五入到千分之一，百分点差从原数值计算后舍入。正式刊发依据必须与审校所见相同。任何有关来源更新都要求重新核校。旧刊发内容及来源保持按原版查看，重发则显示旧版已被替代。

## 公开披露核校
样本（分母）少于 10 的网点不得公布精确实测规模与结果，即使各篇单独看似合规也一样。送审与审校会给出披露结论：可公开精确值，或只能发布经审校的区间摘要（千分比向外对齐到 0.1 个百分点，两期差同样给区间）。所有纳入网点样本不少于 10 且没有间接暴露时，公开页、公开凭证、刊发清单、复核入口都显示精确值；否则公开侧只显示区间摘要，网点明细只出现在编辑工作台的"公开披露核校"中。已刊发的精确范围若与本期综合值相减能还原出小样本网点，即判定间接披露并降级；同一月份、同一指标的重叠公开范围会使送审版披露结论变化，必须退回重评后才能再次刊发。普通公开页、凭证下载和复核入口遵循同一份披露结论；原稿证据仍可在内部逐条核对。

## HTTP
GET /api/catalog、/api/sources（可用 site,metric,period,history=1）；POST /api/sources 传 site,metric,period,revision,document,summary,numerator,denominator。
POST /api/measure 预览（metric,period,baseline 可空,scope 网点编号数组）。
GET /api/work 和 /api/work/RECYCLE，POST /api/work 新建草稿（同预览字段另加 id,title,copy）。
POST /api/work/RECYCLE/{edit,propose,review,publish,reopen} 提交 expected（声明版本）、fingerprint（所见事实）、note；edit 同新建字段，review 另含 verdict=approve 或 return。
所有办理写入附 actor 和 request（大写唯一编号）。相同输入与流水返回原办理结果。
GET /api/public、/api/public/RECYCLE/1（download=1 下载固定版本）、/api/compare/RECYCLE?prior=1&next=2，/api/verify/RECYCLE/1 与 download=1 遵循公开披露结论。

采集进度 /api/collection?period=2026-11 可按指标核对网点覆盖，零样本不是缺项。/api/impact?site=EAST&metric=reuse&period=2026-11&revision=1 查内部送审引用和已刊发版本。/api/register 支持 since、until、metric，download=1 导出公开目录。/api/measure 预览统计并返回披露结论（POST 同 /api/measure）。
