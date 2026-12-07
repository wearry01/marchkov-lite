# Marchkov-Lite

Marchkov-Lite 是适用于 iPhone 的非官方北大通勤班车工具。在 Safari 中查看乘车码，或按当前位置预约燕园与新燕园之间的班车。

[安装](#安装) · [用法](#用法) · [进阶](#进阶) · [Q&A](#qa)

## 安装

准备好能使用北大班车服务的校内账号和 iPhone。主屏幕书签会在默认浏览器中打开，请将 Safari 设为默认浏览器。[Apple 默认浏览器说明](https://support.apple.com/guide/iphone/change-the-default-apps-iphc57feab64/27/ios/27)

1. 安装 [Userscripts](https://apps.apple.com/cn/app/userscripts/id1463298887)，打开一次 App。在 Safari 中启用扩展并授权它访问 `wproc.pku.edu.cn`。[Userscripts 安装说明](https://github.com/quoid/userscripts#ios-ipados)
2. 在 iPhone 上使用 Safari 打开[网页脚本 0.7.3](https://raw.githubusercontent.com/wearry01/marchkov-lite/main/downloads/v0.7.3/Marchkov-Lite-Safari-0.7.3.user.js)，点 Userscripts 扩展图标，按提示安装。也可以把下载的 `.user.js` 文件存入 Userscripts 的脚本目录。
3. 在 Safari 打开[班车出码页](https://wproc.pku.edu.cn/v2/site/index?marchkov=qr)。如果出现 IAAA，先完成登录，等页面跳回班车页。关掉出码面板后，点「共享 → 添加到主屏幕」。如果看到「作为网页 App 打开」开关，请关闭它，再点「添加」。这样主屏幕图标会在 Safari 中打开，沿用 Userscripts 和原来的登录会话。[Apple 书签指南](https://support.apple.com/guide/iphone/bookmark-a-website-iph42ab2f3a7/ios) · [WebKit 主屏幕书签说明](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/#every-site-can-be-a-web-app-on-ios-and-ipados)

升级时，在 Userscripts 中用新版替换旧脚本。

## 用法

首次使用或登录到期时，页面会自动打开 IAAA。完成认证并跳回班车页后，脚本会继续原来的操作。

### 一键出码

点主屏幕图标，Safari 会打开班车网页，显示当前时间前后 10 分钟内最接近的一班已预约班车的二维码。也可以点「查看已有预约」，从最近 10 分钟发车的班次和未来班次中取码。

### 定位找车

没有临近预约时，点「定位找车」。首次用到定位时，可以按 Safari 提示授权。定位不可用或靠近新燕园边界时，可手动选方向。

- 在新燕园校区内，找 **新燕园 → 燕园**。
- 在新燕园校区外，找 **燕园 → 新燕园**。

如果前后 10 分钟内有满座或已到发车时间的同方向班次，脚本会先尝试获取班车系统签发的临时码。否则会从当天起查到未来第 7 天，优先使用相同日期的已有同向预约，或找到最早一班有余座、尚未发车的车。确认预约后可直接显示该班二维码。

### 一键自动预约

1. 用 Safari 打开[自动预约设置页](https://wproc.pku.edu.cn/v2/site/index#marchkov=setup)，点「生成专属启动地址」，再点「准备添加书签」。
2. 用 Safari 的「共享」菜单选择「添加到主屏幕」或「添加书签」。如果看到「作为网页 App 打开」，请关闭它。保存后，回到页面点「完成设置」。

以后打开这个专属书签，有临近预约就出码，找不到时会自动定位找车，必要时预约并出码。专属地址用于授权自动预约，请留在自己的设备上。

## 进阶

### 快捷指令启动器（可选）

想用操作按钮、Siri 或轻点背面时，可以导入[已签名的 Safari 启动器](https://github.com/wearry01/marchkov-lite/raw/refs/heads/main/downloads/v0.7.3/Marchkov-Lite-Safari-0.7.3.shortcut)。要让快捷指令也能自动预约，在班车页的自动预约设置里点「复制地址」，将专属地址粘贴到启动器的「URL」动作。也可以打开启动器的编辑页，从「详细信息」中添加到主屏幕。已经安装或绑定过的 Safari 启动器可直接使用。[Apple 快捷指令主屏幕设置指南](https://support.apple.com/en-lamr/guide/shortcuts/apd735880972/ios)

自行构建启动器时，在 macOS 的源码目录运行 `python3 build.py`，由系统的 `shortcuts sign` 签名。

### 操作按钮、Magic Button 和 Siri

- **iPhone 操作按钮。** 前往「设置 → 操作按钮」，滑到「快捷指令」，轻点下方的选取按钮并选择 Marchkov-Lite Safari 启动器。长按操作按钮运行。[Apple 操作按钮指南](https://support.apple.com/zh-cn/guide/iphone/iphe89d61d66/ios)
- **Siri。** 可以把启动器重命名为「班车出码」，再唤起 Siri 说「运行班车出码」。从锁屏打开 Safari 时，iPhone 会要求解锁。[Apple Siri 指南](https://support.apple.com/guide/shortcuts/run-shortcuts-with-siri-apd07c25bb38/ios)
- **轻点背面。** 前往「设置 → 辅助功能 → 触控 → 轻点背面」，为轻点两下或三下选择同一条 Safari 启动器。[Apple 轻点背面指南](https://support.apple.com/zh-cn/111772)

## Q&A

### Q1. 学号和密码交给谁？

学号和密码只在北大官方 IAAA 网页填写。Safari 管理登录会话，脚本借助该会话向班车系统查询、预约和取码。登录过程中，Safari 会短暂保存待继续的操作，以便认证回来后接着执行。

### Q2. 什么时候会定位，坐标会传给谁？

只有找车时才会请求定位。精确坐标在 iPhone 上用于判断是否位于新燕园，发往班车系统的是日期、线路和班次等预约信息。你也可以手动选择方向。

### Q3. 为什么只做这几个功能？

Lite 优先解决临出门时的找车和上车前取码。需要挑选日期和班次、使用其他线路、取消预约或查看完整记录时，请使用北大班车系统。[北大班车系统](https://wproc.pku.edu.cn/v2/site/index)

### Q4. 临时码能保证座位吗？

临时码由班车系统签发，供现场核验。座位安排以现场为准。如果预约结果显示「待确认」，请到班车系统的「我的预约」核对。

### Q5. 什么时候会触发重新登录？

出码或找车时，如果班车系统要求重新认证，脚本会打开 IAAA。常见情况包括首次使用、校方会话到期、清除站点数据，或换到尚未登录的浏览器个人资料。重新打开 Safari 时，只要会话还有效，就可以继续用。完成认证并跳回班车页后，脚本会续接原操作。已经约成功的班次会直接取码。

### Q6. 非 iPhone 用户也能用吗？

同一份网页脚本可以装在其他支持用户脚本的浏览器里。iPad 和 Mac 可用 Safari 搭配 Userscripts，Android 可用 Firefox 搭配 Tampermonkey，Windows 和 Linux 可用支持 Tampermonkey 的桌面浏览器。[Userscripts 安装说明](https://github.com/quoid/userscripts#installation) · [Firefox Android 扩展](https://addons.mozilla.org/en-US/android/addon/tampermonkey/) · [Tampermonkey 浏览器支持](https://www.tampermonkey.net/faq.php?locale=en&q=Q406)

安装网页脚本后，在同一个浏览器里打开启动链接，也可以把链接收藏为书签。项目目前主要在 iPhone 上验证，其他设备的登录跳转、定位和预约流程尚待实测。定位不可用时，可以手动选方向。[打开班车出码](https://wproc.pku.edu.cn/v2/site/index?marchkov=qr)

## 开发与许可

在源码目录用 Python 3 打包网页脚本。

```sh
python3 build_safari.py
```

项目代码采用 [MIT 许可](LICENSE)。二维码由本机的 [qrcode-generator 2.0.4](vendor/qrcode-generator-LICENSE.txt) 绘制。该库附有自己的 MIT 许可。

新燕园边界数据来自 OpenStreetMap，© OpenStreetMap contributors，采用 ODbL。[校区边界](https://www.openstreetmap.org/way/217111712) · [许可与署名](https://www.openstreetmap.org/copyright)

- [北京大学通勤班车与预约操作手册](https://www.cpc.pku.edu.cn/jtcx/tqbc.htm)
- [Marchkov-Helper 的班次和预约接口实现](https://github.com/VariantConst/Marchkov-Helper/blob/main/lib/services/reservation_service.dart)
