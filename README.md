# Marchkov-Lite

Marchkov-Lite 是适用于 iPhone 的非官方北大通勤班车工具，支持查看已有预约的乘车码，以及按当前位置预约燕园与新燕园之间的班车。

[Safari 版](#safari-版) · [Scriptable 版](#scriptable-版) · [用法](#用法) · [进阶](#进阶) · [Q&A](#qa)

## 安装

### Safari 版

Safari 版 0.7.0 为试用版，可独立完成出码、定位预约和临时码查询。登录和会话留在 Safari。

1. 安装 [Userscripts](https://apps.apple.com/cn/app/userscripts/id1463298887)，打开一次 App，在 Safari 中启用扩展并授权它访问 `wproc.pku.edu.cn`。[Userscripts 安装说明](https://github.com/quoid/userscripts#ios-ipados)
2. 在 Safari 打开[脚本下载链接](https://raw.githubusercontent.com/wearry01/marchkov-lite/main/downloads/v0.7.0/Marchkov-Lite-Safari-0.7.0.user.js)，点 Safari 的 Userscripts 扩展图标，按提示安装。也可以把下载的 `.user.js` 文件存入 Userscripts 的脚本目录。
3. 导入[已签名的 Safari 启动器](https://github.com/wearry01/marchkov-lite/raw/refs/heads/main/downloads/v0.7.0/Marchkov-Lite-Safari-0.7.0.shortcut)，在「快捷指令」里将它添加到主屏幕。启动器通过系统默认浏览器打开网页，请用 Safari 运行。[Apple 默认浏览器说明](https://support.apple.com/guide/iphone/change-the-default-apps-iphc57feab64/27/ios/27)

点一下主屏幕图标会打开班车网页并查询前后 10 分钟内的预约。需要登录时，按 IAAA 页面提示操作，跳回班车页后继续。没有临近预约时，点「定位找车」，脚本会尝试获取临时码，或者在你确认后预约并出码。

如果希望**没有预约时也能一键订车**，在班车页点「设置一键预约」，复制专属地址，粘贴到 Safari 启动器的「URL」动作中。这一步只做一次。以后从此入口启动，脚本会在需要时自动定位和预约。请把专属地址留在自己的设备上，它用于授权这个入口执行预约。[打开设置页](https://wproc.pku.edu.cn/v2/site/index#marchkov=setup)

### Scriptable 版

开始前，准备好可以使用北大班车服务的校内账号，并在 iPhone 上安装 [Scriptable](https://apps.apple.com/app/scriptable/id1405459188)。

1. [下载 Marchkov-Lite 0.6.5 脚本](https://github.com/wearry01/marchkov-lite/raw/refs/heads/main/downloads/v0.6.5/Marchkov-Lite-0.6.5.scriptable)，存到「文件」。在「文件」中分享给 Scriptable，按提示添加。保留脚本名 `Marchkov-Lite-0.6.5`，快捷指令会按这个名字打开脚本。
2. 在 Scriptable 里运行脚本，先点「最近一班乘车码」，确认可以读取预约。脚本会先尝试通过北大单点登录恢复会话。如提示「打开 IAAA 登录」，完成认证并等网页跳回班车系统，再关闭内置网页。脚本会接着完成原来的操作。

如果分享导入失败，可以使用 iCloud 同步导入。启用 Scriptable 的 iCloud 同步后，把[备用 JavaScript 文件](https://github.com/wearry01/marchkov-lite/raw/refs/heads/main/downloads/v0.6.5/Marchkov-Lite-0.6.5.js)存入「文件」里的 `iCloud Drive/Scriptable` 文件夹，再回到 Scriptable 打开脚本。

## 用法

### 最近一班乘车码

打开已有预约中时间最接近的一班的二维码。已发车的预约只回看 10 分钟，未来的预约也可以查询。这个入口只查已有预约，适合上车前直接出码。

### 定位预约最近一班

点选后，按当前位置选择乘车方向并预约最早一班有余座、尚未发车的车。首次用到定位时，可以按系统提示授权 Scriptable。定位不可用或靠近校区边界时，手动选择方向即可。

- 在新燕园校区内，预约 **新燕园 → 燕园**。
- 在新燕园校区外，预约 **燕园 → 新燕园**。

脚本从当天起查到未来第 7 天。若查到已有的同向预约，会显示该预约。预约成功后，回到菜单的「最近一班乘车码」即可查看乘车码。

## 进阶

### 快捷指令（Shortcuts）与主屏幕

1. [下载已签名的一键出码快捷指令](https://github.com/wearry01/marchkov-lite/raw/refs/heads/main/downloads/v0.6.5/Marchkov-Lite-QR-0.6.5.shortcut)，在 iPhone 上打开文件并按提示导入。升级时，请一起导入同一版本的脚本和快捷指令。
2. 在「快捷指令」中打开 `Marchkov-Lite-出码-0.6.5` 的编辑页，点「详细信息」并选择「添加到主屏幕」。[Apple 主屏幕设置指南](https://support.apple.com/en-lamr/guide/shortcuts/apd735880972/ios)

**一键出码可能自动预约。** 它先查当前时间前后 10 分钟内的已有预约。有预约就出码，否则按定位找同方向的车。若这个时间段内有满座或已到发车时间的班次，会优先尝试获取临时乘车码。其余情况下，脚本会使用已有同向预约或自动预约，成功后出码。

### iPhone 操作按钮与 Magic Button

- **直接绑定。** 在支持操作按钮的 iPhone 上，前往「设置 → 操作按钮」，滑到「快捷指令」，轻点下方的选取按钮并选择 Marchkov-Lite 出码快捷指令。长按操作按钮即可运行。[Apple 操作按钮指南](https://support.apple.com/zh-cn/guide/iphone/iphe89d61d66/ios)
- **接入 Magic Button 菜单。** 如果你已有一个用按钮唤出的多功能菜单，在「从菜单中选取」里加一项「班车出码」，并在该分支添加「运行快捷指令」，选择刚导入的 Marchkov-Lite 出码快捷指令。[Apple 菜单操作指南](https://support.apple.com/en-gb/guide/shortcuts/apdd7bf369da/ios)

### Siri 与轻点背面

- **Siri。** 可以先把快捷指令重命名为「班车出码」，再唤起 Siri 说「运行班车出码」。如果手机锁着，Siri 会要求解锁以打开 Scriptable。[Apple Siri 指南](https://support.apple.com/guide/shortcuts/run-shortcuts-with-siri-apd07c25bb38/ios)
- **轻点背面。** 前往「设置 → 辅助功能 → 触控 → 轻点背面」，为轻点两下或三下选择同一条出码快捷指令。[Apple 轻点背面指南](https://support.apple.com/zh-cn/111772)

## Q&A

### 学号和密码交给谁？

学号和密码只在北大官方 IAAA 页面填写，由校方完成认证。会话 Cookie 由 Safari 或 Scriptable 的内置网页管理。脚本借助当前网页的会话直接向北大班车系统查询预约、提交预约和获取乘车码。

### 划掉 Scriptable 后为什么有时要重新登录？

强制退出可能结束内置网页的临时会话。重新打开时，如果学校的单点登录仍有效，脚本会自动恢复班车会话。如果 IAAA 也要求认证，按页面提示登录即可。

### 什么时候会定位，坐标会传给谁？

定位只发生在你使用「定位预约最近一班」，或一键出码找不到临近预约而需要找车时。精确坐标只用于在 iPhone 上判断是否位于新燕园。发往班车系统的是预约所需的日期、线路和班次等信息。你也可以手动选择方向。

### 为什么只做这几个功能？

Lite 把上车前取码和临时预约下一班这两件常用操作放进两个入口。只想出码时，直接查已有预约即可。需要挑选日期和班次、使用其他线路、取消预约或查看完整记录时，请使用北大班车系统。[北大班车系统](https://wproc.pku.edu.cn/v2/site/index)

### 临时乘车码可以当作预约凭证吗？

临时码由班车系统签发，供现场核验。座位安排以现场为准。如果预约结果显示「待确认」，可到班车系统的「我的预约」查看。

## 开发与许可

在源码目录用 Python 3 重新打包。出码快捷指令由 macOS 的 `shortcuts sign` 签名。

```sh
python3 build_scriptable.py --javascript-output Marchkov-Lite-0.6.5.js
python3 build.py --home-launcher
python3 build_safari.py
python3 build.py --safari-launcher
```

项目代码采用 [MIT 许可](LICENSE)。二维码由本机的 [qrcode-generator 2.0.4](vendor/qrcode-generator-LICENSE.txt) 绘制，该库附有自己的 MIT 许可。

新燕园边界数据来自 OpenStreetMap，© OpenStreetMap contributors，采用 ODbL。[校区边界](https://www.openstreetmap.org/way/217111712) · [许可与署名](https://www.openstreetmap.org/copyright)

- [北京大学通勤班车与预约操作手册](https://www.cpc.pku.edu.cn/jtcx/tqbc.htm)
- [Scriptable 定位接口](https://scriptable.app/docs/reference/location/)
- [Marchkov-Helper 的班次和预约接口实现](https://github.com/VariantConst/Marchkov-Helper/blob/main/lib/services/reservation_service.dart)
