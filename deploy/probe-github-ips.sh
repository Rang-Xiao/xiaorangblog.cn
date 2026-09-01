#!/usr/bin/env bash
# 探测哪些 github.com 前端 IP 当前可用（仅诊断用，不参与部署）
IPS="140.82.112.3 140.82.112.4 140.82.113.3 140.82.113.4 140.82.114.3 140.82.114.4 140.82.116.3 140.82.116.4 140.82.121.3 140.82.121.4 192.30.255.112 192.30.255.113 20.205.243.166 4.237.22.38 20.27.177.113 20.26.156.215 20.201.28.151 20.207.73.82 20.233.83.145 20.248.137.48 20.29.134.23 20.87.245.0"
for ip in $IPS; do
  code=$(curl -s -o /dev/null -w '%{http_code}' -m 5 \
    --connect-to github.com:443:$ip:443 \
    -X POST https://github.com/login/oauth/access_token \
    -H 'Accept: application/json' -d 'client_id=a&client_secret=b&code=c')
  echo "$ip -> $code"
done
