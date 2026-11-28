# kuro + shiro

two monochrome icon packs for samsung one ui. 767 icons, rounded squares, and little 38% glyphs.

![kuro and shiro icon previews](art/preview.png)

**[kuro.apk](https://github.com/houars/kuro-shiro/releases/latest/download/kuro.apk) · [shiro.apk](https://github.com/houars/kuro-shiro/releases/latest/download/shiro.apk)**

### install

1. download and open either apk. allow installs from that app if android asks.
2. open **good lock → theme park → icon → create new → icon → iconpack**.
3. pick **kuro** or **shiro** under third party icon packs. save and apply.

*vibecoded. we'll all cry about it later.*

[artwork credits](art/credits.md)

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
