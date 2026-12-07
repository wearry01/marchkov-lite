# Marchkov-Lite

适用于 iPhone 的非官方北大通勤班车工具，支持主屏幕一键打开最近一班已预约班车的乘车码，也可以按当前位置预约最近一班车。

## 安装

1. 在 iPhone 安装 [Scriptable](https://apps.apple.com/app/scriptable/id1405459188)，然后[下载 0.6.2 脚本](https://github.com/wearry01/marchkov-lite/raw/refs/heads/main/downloads/v0.6.2/Marchkov-Lite-0.6.2.scriptable)。在「文件」里将它分享给 Scriptable 并添加，保留脚本名 `Marchkov-Lite-0.6.2`。
2. 在 Scriptable 中运行脚本。若提示登录，点「打开班车登录」。在北大统一身份认证页按提示操作，等页面跳回班车系统后，再关闭内置网页。
3. 如需主屏幕一键出码，[下载并导入已签名的快捷指令](https://github.com/wearry01/marchkov-lite/raw/refs/heads/main/downloads/v0.6.2/Marchkov-Lite-QR-0.6.2.shortcut)。在「快捷指令」中打开导入的 `Marchkov-Lite-出码-0.6.2`，选择「添加到主屏幕」。

若导入格式未被识别，可把[备用 JavaScript 文件](https://github.com/wearry01/marchkov-lite/raw/refs/heads/main/downloads/v0.6.2/Marchkov-Lite-0.6.2.js)存进 iCloud Drive 的 Scriptable 文件夹，在 Scriptable 中运行同名脚本。

## 一键出码

每次运行都会重新查询当前账号的预约，并选择与当前时间最接近的一班。已发车的预约在发车后 30 分钟内仍会参与比较，因此 13:00 发车后的一小段时间仍可能显示该班次的码。时间距离相同时优先选尚未发车的班次。乘车码由班车系统提供。

## 连接失败时

0.6.2 使用班车系统自己的官方登录入口 `/api/login/main`。服务器会引导北大 IAAA 在同一内置网页完成登录并返回班车系统。可以先用「最近一班乘车码」验证连接。出现没有预约的提示也表示预约列表查询已经通了。

如果仍有问题，只需反馈结果的「状态」一行。`wproc_load` 指班车首页加载失败，`wproc_login_load` 指官方登录入口加载失败，`wproc_auth_pending` 指关闭内置网页时仍在认证页，`wproc_auth_landing` 指落到了意外的站点。`web_eval` 和 `web_result` 指页面脚本通讯或返回值异常。

## 定位预约

在 Scriptable 菜单点「定位预约最近一班」，首次使用时授权 Scriptable 读取当前位置。

- 定位明确在新燕园校区内时，预约 **新燕园 → 燕园**。
- 定位明确在新燕园校区外时，预约 **燕园 → 新燕园**。
- 定位不可用或定位误差覆盖校区边界时，可手动选本次方向。

脚本按北京时间从当天往后找最早一班有余座、尚未发车的同方向班车，查询范围为当天及之后七天。若预计日期已有同向、尚未发车的预约，会显示该记录。点选定位预约后提交至多一次，班车能否预约以 WProc 的返回为准。若结果待确认，请在北大班车系统查看「我的预约」。

精确坐标只用于 Scriptable 内的边界判断。代码仅在点击定位预约时请求位置，查询班次和提交预约使用日期、编号等业务参数。

校区边界取自 OpenStreetMap 的新燕园校区面。© OpenStreetMap contributors，数据许可为 ODbL。[校区边界](https://www.openstreetmap.org/way/217111712) · [许可与署名](https://www.openstreetmap.org/copyright)

## 重新生成

在源码目录下用 Python 3 打包 Scriptable，使用 macOS 的 `shortcuts sign` 签名出码启动器。

```sh
python3 build_scriptable.py --javascript-output Marchkov-Lite-0.6.2.js
python3 build.py --home-launcher
```

## 许可

项目代码采用 [MIT 许可](LICENSE)。用于在设备上绘制乘车码的 [qrcode-generator 2.0.4](vendor/qrcode-generator-LICENSE.txt) 附有自己的 MIT 许可。校区边界数据采用上文所述的 ODbL。

## 参考

- [北京大学通勤班车与预约操作手册入口](https://www.cpc.pku.edu.cn/jtcx/tqbc.htm)
- [Scriptable 定位接口](https://scriptable.app/docs/reference/location/)
- [Marchkov-Helper 的班次和预约接口实现](https://github.com/VariantConst/Marchkov-Helper/blob/main/lib/services/reservation_service.dart)
