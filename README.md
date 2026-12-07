# Marchkov-Lite

Marchkov-Lite 是适用于 iPhone 的非官方北大通勤班车工具。在 Safari 中查看乘车码，或按当前位置预约燕园与新燕园之间的班车。

[安装](#安装) · [用法](#用法) · [进阶](#进阶) · [Q&A](#qa)

## 安装

准备好能使用北大班车服务的校内账号和 iPhone。主屏幕启动器会通过默认浏览器打开班车页，请使用 Safari。[Apple 默认浏览器说明](https://support.apple.com/guide/iphone/change-the-default-apps-iphc57feab64/27/ios/27)

1. 安装 [Userscripts](https://apps.apple.com/cn/app/userscripts/id1463298887)，打开一次 App。在 Safari 中启用扩展并授权它访问 `wproc.pku.edu.cn`。[Userscripts 安装说明](https://github.com/quoid/userscripts#ios-ipados)
2. 在 Safari 打开[网页脚本 0.7.1](https://raw.githubusercontent.com/wearry01/marchkov-lite/main/downloads/v0.7.1/Marchkov-Lite-Safari-0.7.1.user.js)，点 Userscripts 扩展图标，按提示安装。也可以把下载的 `.user.js` 文件存入 Userscripts 的脚本目录。
3. 导入[已签名的 Safari 启动器](https://github.com/wearry01/marchkov-lite/raw/refs/heads/main/downloads/v0.7.1/Marchkov-Lite-Safari-0.7.1.shortcut)。在「快捷指令」中打开编辑页，在「详细信息」中选择「添加到主屏幕」。[Apple 主屏幕设置指南](https://support.apple.com/en-lamr/guide/shortcuts/apd735880972/ios)

从 0.7.0 升级时，在 Userscripts 中用新版替换旧脚本，然后直接使用已安装的 Safari 启动器或已绑定的专属地址。

## 用法

### 主屏幕一键出码

点主屏幕图标，Safari 会打开班车网页，显示当前时间前后 10 分钟内最接近的一班已预约班车的二维码。也可以点「查看已有预约」，从最近 10 分钟发车的班次和未来班次中取码。

首次使用或登录到期时，页面会自动打开 IAAA。完成认证并跳回班车页后，脚本会继续原来的操作。若登录是在预约成功后才触发的，返回时会直接获取这班车的二维码。

### 定位找车

没有临近预约时，点「定位找车」。首次用到定位时，可以按 Safari 提示授权。定位不可用或靠近新燕园边界时，可手动选方向。

- 在新燕园校区内，找 **新燕园 → 燕园**。
- 在新燕园校区外，找 **燕园 → 新燕园**。

如果前后 10 分钟内有满座或已到发车时间的同方向班次，脚本会先尝试获取班车系统签发的临时码。否则会从当天起查到未来第 7 天，优先使用相同日期的已有同向预约，或找到最早一班有余座、尚未发车的车。确认预约后可直接显示该班二维码。

## 进阶

### 一键自动预约

在班车页点「设置一键预约」，复制专属启动地址，粘贴到 Safari 启动器的「URL」动作中。这一步只做一次。以后从这个入口启动，没有临近预约时会自动定位找车，必要时预约并出码。请把专属地址留在自己的设备上，它用于授权该入口自动预约。[打开设置页](https://wproc.pku.edu.cn/v2/site/index#marchkov=setup)

### 操作按钮、Magic Button 和 Siri

- **iPhone 操作按钮。** 前往「设置 → 操作按钮」，滑到「快捷指令」，轻点下方的选取按钮并选择 Marchkov-Lite Safari 启动器。长按操作按钮运行。[Apple 操作按钮指南](https://support.apple.com/zh-cn/guide/iphone/iphe89d61d66/ios)
- **Magic Button 菜单。** 在现有多功能快捷指令的「从菜单中选取」里添加「班车出码」，再在该分支用「运行快捷指令」调用 Safari 启动器。[Apple 菜单操作指南](https://support.apple.com/en-gb/guide/shortcuts/apdd7bf369da/ios)
- **Siri。** 可以把启动器重命名为「班车出码」，再唤起 Siri 说「运行班车出码」。从锁屏打开 Safari 时，iPhone 会要求解锁。[Apple Siri 指南](https://support.apple.com/guide/shortcuts/run-shortcuts-with-siri-apd07c25bb38/ios)
- **轻点背面。** 前往「设置 → 辅助功能 → 触控 → 轻点背面」，为轻点两下或三下选择同一条 Safari 启动器。[Apple 轻点背面指南](https://support.apple.com/zh-cn/111772)

## Q&A

### 学号和密码交给谁？

学号和密码只在北大官方 IAAA 网页填写。Safari 管理登录会话，脚本借助该会话向班车系统查询、预约和取码。登录过程中，Safari 会短暂保存待继续的操作，以便认证回来后接着执行。

### 什么时候会定位，坐标会传给谁？

只有找车时才会请求定位。精确坐标在 iPhone 上用于判断是否位于新燕园，发往班车系统的是日期、线路和班次等预约信息。你也可以手动选择方向。

### 为什么只做这几个功能？

Lite 优先解决临出门时的找车和上车前取码。需要挑选日期和班次、使用其他线路、取消预约或查看完整记录时，请使用北大班车系统。[北大班车系统](https://wproc.pku.edu.cn/v2/site/index)

### 临时码能保证座位吗？

临时码由班车系统签发，供现场核验。座位安排以现场为准。如果预约结果显示「待确认」，请到班车系统的「我的预约」核对。

## 开发与许可

在源码目录用 Python 3 打包。Safari 启动器由 macOS 的 `shortcuts sign` 签名。

```sh
python3 build_safari.py
python3 build.py
```

项目代码采用 [MIT 许可](LICENSE)。二维码由本机的 [qrcode-generator 2.0.4](vendor/qrcode-generator-LICENSE.txt) 绘制。该库附有自己的 MIT 许可。

新燕园边界数据来自 OpenStreetMap，© OpenStreetMap contributors，采用 ODbL。[校区边界](https://www.openstreetmap.org/way/217111712) · [许可与署名](https://www.openstreetmap.org/copyright)

- [北京大学通勤班车与预约操作手册](https://www.cpc.pku.edu.cn/jtcx/tqbc.htm)
- [Marchkov-Helper 的班次和预约接口实现](https://github.com/VariantConst/Marchkov-Helper/blob/main/lib/services/reservation_service.dart)
