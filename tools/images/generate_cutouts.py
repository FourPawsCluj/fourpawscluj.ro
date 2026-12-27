"""The cut-out animals, made with OpenAI gpt-image-2 (the site's own image model). Raw PNG go to the folder in argv[1].
   Run: OPENAI_API_KEY=... python3 -I tools/images/generate_cutouts.py <raw-dir> [name ...]
   then per picture: swift tools/images/cut.swift <raw.png> <dir>/<name>.png, then tools/images/clean.mjs <dir> and cutouts.sh"""
import base64, concurrent.futures as cf, json, os, sys, urllib.request, uuid
SITE = os.path.expanduser('~/Documents/dev/sites/fourpawscluj.ro/tools/images/raw/')
S = ('Photorealistic studio cut-out photograph of one animal, the whole animal inside the frame with clear space on every side, plain even light grey background, '
     'soft daylight from the upper left, sharp fur or feather detail, natural colours, full-frame camera, deep enough focus that the whole animal is sharp. Only a faint contact shadow. No text, no props, no people.')
P = {
 'dog': ('hero.png', '1024x1536', 'The same golden-red English Cocker Spaniel as in the reference, same olive-green harness. Seen from the ground: the camera lies on the floor at 30 cm height and looks slightly up. The dog trots straight at the camera, one front paw lifted, ears swinging out, mouth open, happy, its head large and close to the lens and its body behind it. The olive-green leash runs from the harness up and out of the upper left of the frame.'),
 'cat': ('pet-cat.png', '1024x1536', 'The same long-haired brown tabby cat as in the reference, sitting upright and calm, front paws together, tail curled round its feet, looking straight into the camera at its own eye height.'),
 'bird': ('pet-bird.png', '1024x1536', 'The same grey cockatiel with yellow face and orange cheek as in the reference, standing upright on its own feet on the floor in three-quarter view, crest raised, the long tail fully visible, head turned to the camera. No hand.'),
 'rabbit': ('pet-rabbit.png', '1024x1024', 'The same light-brown lop-eared rabbit as in the reference, sitting on the floor in three-quarter view, ears hanging down, looking at the camera. No hand, no greens.'),
 'hamster': ('pet-hamster.png', '1024x1024', 'The same golden hamster with white belly as in the reference, standing on its hind feet on the floor, front paws together at its chest, looking at the camera. No hands.'),
 'dragon': ('pet-reptile.png', '1536x1024', 'The same sandy bearded dragon as in the reference, lying on the floor in full side view facing left, head raised, the whole tail visible. No terrarium.'),
}
def one(n):
    ref, size, text = P[n]; b = uuid.uuid4().hex; body = b''
    for k, v in {'model': 'gpt-image-2', 'prompt': text + ' ' + S, 'size': size, 'quality': 'high', 'n': '1'}.items():
        body += f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
    body += f'--{b}\r\nContent-Disposition: form-data; name="image[]"; filename="ref.png"\r\nContent-Type: image/png\r\n\r\n'.encode() + open(SITE + ref, 'rb').read() + f'\r\n--{b}--\r\n'.encode()
    r = urllib.request.Request('https://api.openai.com/v1/images/edits', data=body, headers={'Authorization': 'Bearer ' + os.environ['OPENAI_API_KEY'], 'Content-Type': 'multipart/form-data; boundary=' + b})
    d = json.load(urllib.request.urlopen(r, timeout=400)); open(os.path.join(sys.argv[1], n + '.png'), 'wb').write(base64.b64decode(d['data'][0]['b64_json'])); return n
with cf.ThreadPoolExecutor(3) as ex:
    fs = {ex.submit(one, n): n for n in (sys.argv[2:] or P)}
    for f in cf.as_completed(fs):
        try: print('ok', f.result())
        except Exception as e: print('FAILED', fs[f], e.read().decode()[:300] if hasattr(e, 'read') else e)
