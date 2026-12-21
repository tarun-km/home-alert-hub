# Run your own ntfy server

The apps use the public [ntfy.sh](https://ntfy.sh) server by default. It is fine for trying things out. For daily use, your own server is better:

| | Public ntfy.sh | Your own server |
|---|---|---|
| Messages a day | 250 per home | No limit |
| Works when the internet is down | No | Yes, for everyone on the home Wi-Fi |
| Dead call button noticed after | 1¼ hours or more | 1¼ hours |
| Who can change the rules | ntfy.sh | You |

## Start it

ntfy runs on a Raspberry Pi, a NAS or any always-on Linux computer. With Docker:

```bash
docker run -d --name ntfy --restart unless-stopped -p 8080:80 -v ntfy-cache:/var/cache/ntfy \
  -e NTFY_BASE_URL=http://192.168.1.10:8080 -e NTFY_CACHE_FILE=/var/cache/ntfy/cache.db \
  binwiederhier/ntfy serve
```

Replace `192.168.1.10` with that computer's address, and give it a fixed address in your router. Other ways to install: [ntfy docs](https://docs.ntfy.sh/install/).

## Connect the devices

1. On the first device, set up a new home, then open **Settings > Home** and change **ntfy server** to `http://192.168.1.10:8080`.
2. The QR code and code now belong to your server. On other devices, choose **I have a code** and paste the full address: `http://192.168.1.10:8080/hah-...`
3. In the ntfy app, scan the QR code, or add a subscription and tick **Use another server**.
4. For the ESP32 button, set `ntfy_server` in `secrets.yaml`.

## Know this

- A server that only lives on your home network cannot reach caregivers who are out. For that, put it behind HTTPS on a domain, and [turn on access control](https://docs.ntfy.sh/config/#access-control). Then add the access token in **Settings > Home**.
- On iPhones, ntfy needs [an extra setting](https://docs.ntfy.sh/config/#ios-instant-notifications) for instant alerts from your own server.
- Plain `http` is not encrypted: anyone on your Wi-Fi could read the alerts.
- Put the router and the server on a small UPS, so a power cut does not silence the house.
