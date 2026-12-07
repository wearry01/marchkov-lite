# Marchkov-Lite

适用于 iPhone 的非官方北大通勤班车工具。主屏幕快捷指令可打开乘车码，也可按当前位置预约最近一班车并出码。

## 安装

1. 在 iPhone 安装 [Scriptable](https://apps.apple.com/app/scriptable/id1405459188)，然后[下载 0.6.4 脚本](https://github.com/wearry01/marchkov-lite/raw/refs/heads/main/downloads/v0.6.4/Marchkov-Lite-0.6.4.scriptable)。在「文件」里将它分享给 Scriptable 并添加，保留脚本名 `Marchkov-Lite-0.6.4`。
2. [下载并导入已签名的快捷指令](https://github.com/wearry01/marchkov-lite/raw/refs/heads/main/downloads/v0.6.4/Marchkov-Lite-QR-0.6.4.shortcut)。在「快捷指令」中打开导入的 `Marchkov-Lite-出码-0.6.4`，选择「添加到主屏幕」。升级时请同时导入这两个文件。
3. 直接使用快捷指令，或从 Scriptable 菜单选择出码或预约。首次使用或会话失效时，按提示打开 IAAA 登录，等页面跳回班车系统后再关闭，脚本会继续刚才的操作。

若导入格式未被识别，可把[备用 JavaScript 文件](https://github.com/wearry01/marchkov-lite/raw/refs/heads/main/downloads/v0.6.4/Marchkov-Lite-0.6.4.js)存进 iCloud Drive 的 Scriptable 文件夹，在 Scriptable 中运行同名脚本。

## 一键出码

快捷指令先查当前时间前后 10 分钟内的已有预约。若有，就显示时间最接近的一班的乘车码，时间距离相同时优先选尚未发车的班次。

没有临近预约时，快捷指令按定位找同方向的班车。当前时间前后 10 分钟内若有满座或已到发车时间的同方向班次，会优先尝试获取最近一班的「临时乘车码」。其余情况下，已有同向预约时可直接取码，否则提交一次预约，成功后显示该班次的乘车码。临时码以班车系统实际签发为准。

Scriptable 菜单的「最近一班乘车码」只查询已有预约。已发车班次最多回看 10 分钟，未来预约仍参与比较。

## 连接失败时

出码和预约会检查班车会话。若会话失效，按提示打开 IAAA 完成认证。若关闭网页时还未完成登录，脚本会给出「重新打开 IAAA 登录」的选项。可以用「最近一班乘车码」验证连接，出现没有预约的提示也表示预约列表可读取。

如果仍有问题，只需反馈结果的「状态」一行。`wproc_load` 指班车首页加载失败，`wproc_login_load` 指官方登录入口加载失败，`wproc_auth_pending` 指关闭内置网页时仍在认证页，`wproc_auth_landing` 指落到了意外的站点。`web_eval` 和 `web_result` 指页面脚本通讯或返回值异常。

## 定位预约

在 Scriptable 菜单点「定位预约最近一班」，首次使用时授权 Scriptable 读取当前位置。

- 定位明确在新燕园校区内时，预约 **新燕园 → 燕园**。
- 定位明确在新燕园校区外时，预约 **燕园 → 新燕园**。
- 定位不可用或定位误差覆盖校区边界时，可手动选本次方向。

脚本按北京时间从当天往后找最早一班有余座、尚未发车的同方向班车，查询范围为当天及之后七天。若预计日期已有同向、尚未发车的预约，会显示该记录。只有班车系统明确因会话失效拒绝预约时，脚本才会在重新登录后再提交一次。若结果待确认，请在北大班车系统查看「我的预约」。

定位预约及快捷指令找车时会请求位置。精确坐标只用于 Scriptable 内的边界判断，查询和预约使用日期、编号等业务参数。

校区边界取自 OpenStreetMap 的新燕园校区面。© OpenStreetMap contributors，数据许可为 ODbL。[校区边界](https://www.openstreetmap.org/way/217111712) · [许可与署名](https://www.openstreetmap.org/copyright)

## 重新生成

在源码目录下用 Python 3 打包 Scriptable，使用 macOS 的 `shortcuts sign` 签名出码启动器。

```sh
python3 build_scriptable.py --javascript-output Marchkov-Lite-0.6.4.js
python3 build.py --home-launcher
```

## 许可

项目代码采用 [MIT 许可](LICENSE)。用于在设备上绘制乘车码的 [qrcode-generator 2.0.4](vendor/qrcode-generator-LICENSE.txt) 附有自己的 MIT 许可。校区边界数据采用上文所述的 ODbL。

## 参考

- [北京大学通勤班车与预约操作手册入口](https://www.cpc.pku.edu.cn/jtcx/tqbc.htm)
- [Scriptable 定位接口](https://scriptable.app/docs/reference/location/)
- [Marchkov-Helper 的班次和预约接口实现](https://github.com/VariantConst/Marchkov-Helper/blob/main/lib/services/reservation_service.dart)
