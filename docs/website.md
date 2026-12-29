# Audacity Tools の紹介サイト

ページのソースは [`site/`](../site/) にあります。公開用のビルドでは CSS とコピー用の JavaScript をページに埋め込み、CSP とキャッシュ用のヘッダーを生成します。

[英語版](https://audacity-tools.asari194617.com/) · [日本語版](https://audacity-tools.asari194617.com/ja/)

## ローカルで確認する

リポジトリのルートで次を実行し、<http://localhost:8080> を開きます。Cloudflare のレスポンスヘッダーは、Cloudflare が配信するページで確認してください。

```sh
npm ci
site_output=$(node scripts/build-website.mjs) &&
  python3 -m http.server 8080 --bind 127.0.0.1 --directory "$site_output"
```

## Cloudflare Workers Static Assets に公開する

Node.js 24 LTS と最新の [Cloudflare CLI](https://developers.cloudflare.com/cf/get-started/) を使います。初回は `cf auth login` で公開先アカウントにサインインします。

```sh
npm install --global cf@latest
cf auth login
```

リポジトリのルートで、配信ファイルを確認してから公開します。

```sh
npm ci
npm run build &&
  cf deploy --prebuilt --dry-run &&
  cf deploy --prebuilt
```

`cf` は [`cloudflare.config.ts`](../cloudflare.config.ts) に従って、ビルド済みの静的ファイルと Markdown 配信用の Worker を公開し、独自ドメインを接続します。

[Cloudflare のビルド済み出力の公開手順](https://developers.cloudflare.com/cf/projects/#deploy-a-prebuilt-build)

Cloudflare Web Analytics のスクリプトは Cloudflare が自動で挿入します。ビルドで生成する CSP は、そのスクリプトと計測先を許可します。 [Cloudflare の CSP 設定](https://developers.cloudflare.com/fundamentals/reference/policies-compliances/content-security-policies/#product-requirements)

## クローラーと Markdown 配信

クロール方針は [`site/robots.txt`](../site/robots.txt) で管理します。検索インデックスへの登録を許可し、AI の学習や回答生成への入力は拒否する方針です。ページの `Content-Signal` ヘッダーにも同じ値を使います。

サイトマップは `site/` 配下の HTML にある canonical URL からビルド時に生成します。公開ページを追加・削除したら、再ビルドしてデプロイしてください。

英語版と日本語版の Markdown は同じ HTML から生成します。公開後は各ページの URL に `Accept: text/markdown` を指定して確認できます。

```sh
curl -i -H 'Accept: text/markdown' https://audacity-tools.asari194617.com/ja/
```

## フォントを更新する

Open Sans と Noto Sans JP は `site/fonts/` から配信します。同じディレクトリに各フォントの SIL Open Font License を収録しています。 [Open Sans の配布元](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/opensans) · [Noto Sans JP の配布元](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/notosansjp)

日本語版の文言を変更したら、配布元の `NotoSansJP[wght].ttf` と [FontTools](https://fonttools.readthedocs.io/en/latest/subset/) を使って、ページで使う文字の WOFF2 を生成します。

```sh
python3 -c 'from pathlib import Path; print("".join(sorted({c for c in Path("site/ja/index.html").read_text(encoding="utf-8") if not c.isascii()})))' > /tmp/audacity-tools-ja-characters.txt
pyftsubset 'NotoSansJP[wght].ttf' \
  --text-file=/tmp/audacity-tools-ja-characters.txt \
  --flavor=woff2 --output-file=site/fonts/noto-sans-jp.woff2
```
