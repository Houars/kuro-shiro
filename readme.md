# kuro + shiro

two monochrome icon packs for samsung one ui. 750+ icons per pack, with rounded squares and little 38% glyphs.
<!-- round the exact icon count down to the nearest 50. keep the exact count in the release notes. -->

completely free and ad-free, with no subscriptions.

![kuro and shiro icon previews](art/preview.png)

**[kuro.apk](https://github.com/houars/kuro-shiro/releases/latest/download/kuro.apk) · [shiro.apk](https://github.com/houars/kuro-shiro/releases/latest/download/shiro.apk)**

### install

1. download and open either apk. allow installs from that app if android asks.
2. open **good lock → theme park → icon → create new → icon → iconpack**.
3. pick **kuro** or **shiro** under third party icon packs. save and apply.

[website](https://houars.github.io/kuro-shiro/) · [request an icon](https://github.com/houars/kuro-shiro/issues/new?template=missing-icon.md) · [artwork credits](art/credits.md)

<details>
<summary>build from source</summary>

jdk 17, android sdk 35, and python 3.10+.

```sh
python -m pip install -r requirements.txt
python generate.py
./gradlew :kuro:assembleRelease :shiro:assembleRelease
```

the release build is unsigned. use `gradlew.bat` on windows. `python update.py` uses adb to build local debug packs with your phone’s icons.

</details>

<p align="center">
  <sub><em>vibecoded with questionable confidence.</em><br>
  we'll all cry about it later.</sub>
</p>
