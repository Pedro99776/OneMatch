"""
Mede o tempo das chamadas principais da API num servidor de verdade e compara
com os limites de scripts/bench_budgets.json.

Uso (com uma conta de teste, nunca a de um usuário real):
    BENCH_EMAIL=... BENCH_PASSWORD=... python scripts/bench_api.py --base https://sua-api
Opções:
    --runs N     chamadas por rota (padrão 6; vale a mediana)
    --out ARQ    salva os resultados em JSON (para comparar depois)
    --no-check   só mede, sem falhar por limite

Como mede: faz login uma vez, dá uma chamada de aquecimento por rota (a
primeira pode pegar o servidor acordando) e depois N chamadas seguidas na
mesma conexão. Mostra mediana e pior caso. Sai com código 1 se alguma mediana
passar do limite. Só usa a biblioteca padrão do Python.
"""
import argparse
import json
import os
import statistics
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROUTES = [
    '/api/auth/me/',
    '/api/auth/profile/me/',
    '/api/chat/current/',
    '/api/matching/current/',
    '/api/discover/feed/',
]
FLOOR = 'sem login (piso da rede)'


def request(base, path, token=None, data=None):
    headers = {'Content-Type': 'application/json', 'User-Agent': 'onematch-bench'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(base + path, data=body, headers=headers, method='POST' if body else 'GET')
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            payload = resp.read()
            status = resp.status
    except urllib.error.HTTPError as err:
        payload = err.read()
        status = err.code
    return status, (time.perf_counter() - t0) * 1000, payload


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--base', default=os.environ.get('BENCH_API_URL', '').rstrip('/'))
    parser.add_argument('--runs', type=int, default=6)
    parser.add_argument('--out')
    parser.add_argument('--no-check', action='store_true')
    parser.add_argument('--budgets', default=str(Path(__file__).with_name('bench_budgets.json')))
    args = parser.parse_args()

    email, password = os.environ.get('BENCH_EMAIL'), os.environ.get('BENCH_PASSWORD')
    if not args.base or not email or not password:
        sys.exit('Defina --base (ou BENCH_API_URL), BENCH_EMAIL e BENCH_PASSWORD.')

    status, _, payload = request(args.base, '/api/auth/login/', data={'email': email, 'password': password})
    if status != 200:
        sys.exit(f'Login falhou ({status}): {payload[:200]!r}')
    token = json.loads(payload)['access']

    results = {}
    # Piso: o servidor recusa sem consultar o banco, então mede só a rede até ele
    request(args.base, '/api/auth/me/')
    results[FLOOR] = [request(args.base, '/api/auth/me/')[1] for _ in range(args.runs)]

    for path in ROUTES:
        status, first, _ = request(args.base, path, token)
        if status >= 400:
            print(f'  aviso: {path} respondeu {status}', file=sys.stderr)
        results[path] = [request(args.base, path, token)[1] for _ in range(args.runs)]
        results[path + ' (aquecimento)'] = [first]

    budgets = json.loads(Path(args.budgets).read_text(encoding='utf-8'))
    over = []
    print(f'\n{"chamada":34s} {"mediana":>8s} {"pior":>7s} {"limite":>7s}')
    for name, values in results.items():
        if name.endswith('(aquecimento)'):
            continue
        med, worst = statistics.median(values), max(values)
        limit = budgets.get(name)
        mark = ''
        if limit is not None and med > limit:
            mark = '  ACIMA DO LIMITE'
            over.append(name)
        print(f'{name:34s} {med:7.0f}ms {worst:6.0f}ms {limit or "-":>6}{"ms" if limit else ""}{mark}')

    if args.out:
        Path(args.out).write_text(json.dumps({
            'base': args.base, 'runs': args.runs, 'quando': time.strftime('%Y-%m-%d %H:%M'),
            'ms': {k: [round(v) for v in vs] for k, vs in results.items()},
        }, ensure_ascii=False, indent=2), encoding='utf-8')
        print(f'\nResultados salvos em {args.out}')

    if over and not args.no_check:
        print(f'\n{len(over)} chamada(s) acima do limite: {", ".join(over)}')
        sys.exit(1)
    print('\nTudo dentro dos limites.' if not args.no_check else '')


if __name__ == '__main__':
    main()
