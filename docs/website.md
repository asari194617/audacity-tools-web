# Audacity Tools の紹介サイト

ページのソースは [`site/`](../site/) にあります。公開用のビルドでは CSS とコピー用の JavaScript をページに埋め込み、CSP とキャッシュ用のヘッダーを生成します。

[英語版](https://audacity-tools.asari194617.com/) · [日本語版](https://audacity-tools.asari194617.com/ja/)

## ローカルで確認する

リポジトリのルートで次を実行し、<http://localhost:8080> を開きます。Cloudflare のレスポンスヘッダーは、Cloudflare が配信するページで確認してください。

```sh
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
site_output=$(node scripts/build-website.mjs) &&
  cf deploy "$site_output" --dry-run &&
  cf deploy "$site_output"
```

`cf` は [`cloudflare.config.ts`](../cloudflare.config.ts) の Worker 名で生成済みのファイルを配信し、設定した独自ドメインを接続します。

[Cloudflare の静的アセット公開手順](https://developers.cloudflare.com/cf/projects/#deploy-a-static-assets-directory)

Cloudflare Web Analytics のスクリプトは Cloudflare が自動で挿入します。ビルドで生成する CSP は、そのスクリプトと計測先を許可します。 [Cloudflare の CSP 設定](https://developers.cloudflare.com/fundamentals/reference/policies-compliances/content-security-policies/#product-requirements)

## フォントを更新する

Open Sans と Noto Sans JP は `site/fonts/` から配信します。同じディレクトリに各フォントの SIL Open Font License を収録しています。 [Open Sans の配布元](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/opensans) · [Noto Sans JP の配布元](https://github.com/google/fonts/tree/ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9/ofl/notosansjp)

日本語版の文言を変更したら、配布元の `NotoSansJP[wght].ttf` と [FontTools](https://fonttools.readthedocs.io/en/latest/subset/) を使って、ページで使う文字の WOFF2 を生成します。

```sh
python3 -c 'from pathlib import Path; print("".join(sorted({c for c in Path("site/ja/index.html").read_text(encoding="utf-8") if not c.isascii()})))' > /tmp/audacity-tools-ja-characters.txt
pyftsubset 'NotoSansJP[wght].ttf' \
  --text-file=/tmp/audacity-tools-ja-characters.txt \
  --flavor=woff2 --output-file=site/fonts/noto-sans-jp.woff2
```
