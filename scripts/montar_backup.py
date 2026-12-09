"""Monta o zip do backup do Airsoft Base Brasil a partir do resultado de `select public.backup_completo_servico() as backup`.

Uso: python3 montar_backup.py <arquivo com o resultado da consulta> <zip de saída>
Aceita o resultado como o JSON puro da função ou como a resposta completa da ferramenta de SQL.
"""
import io, json, re, sys, zipfile, datetime

entrada, saida = sys.argv[1], sys.argv[2]
texto = open(entrada, encoding='utf-8').read()

def extrair(t):
    t = t.strip()
    try:
        obj = json.loads(t)
    except json.JSONDecodeError:
        obj = None
    if isinstance(obj, dict) and 'dados' in obj:
        return obj
    if isinstance(obj, dict) and 'result' in obj:
        t = obj['result']
    m = re.search(r'<untrusted-data-[^>]+>\s*(\[.*\])\s*</untrusted-data-', t, re.S)
    if m:
        t = m.group(1)
    linhas = json.loads(t)
    b = linhas[0]['backup']
    return json.loads(b) if isinstance(b, str) else b

b = extrair(texto)
dados, arquivos, migracoes = b['dados'], b['arquivos'], b['migracoes']
assert len(dados) >= 60, 'Backup incompleto: poucas tabelas.'
gerado = b['gerado_em']
total = sum(len(v) for v in dados.values())

zbuf = io.BytesIO()
with zipfile.ZipFile(zbuf, 'w', zipfile.ZIP_DEFLATED) as z:
    for t in sorted(dados):
        z.writestr(f'dados/{t}.json', json.dumps(dados[t], ensure_ascii=False, indent=1))
    cel = lambda v: '"' + str('' if v is None else v).replace('"', '""') + '"'
    csv = [['Pasta', 'Caminho', 'Bytes', 'Criado em']] + [[a['bucket'], a['caminho'], a['bytes'], a['criado_em']] for a in arquivos]
    z.writestr('arquivos-guardados.csv', '﻿' + '\r\n'.join(';'.join(cel(v) for v in l) for l in csv))
    for i, m in enumerate(migracoes, 1):
        z.writestr(f"estrutura-do-banco/{i:03d}_{m['versao']}_{m['nome']}.sql", m['sql'] + '\n')
    z.writestr('resumo.json', json.dumps({'gerado_em': gerado, 'tabelas': len(dados), 'linhas': total,
        'arquivos_guardados': len(arquivos), 'alteracoes_do_banco': len(migracoes),
        'linhas_por_tabela': {t: len(dados[t]) for t in sorted(dados)}}, ensure_ascii=False, indent=2))
    z.writestr('LEIA-ME.txt', '\r\n'.join([
        'Backup do Airsoft Base Brasil',
        'Gerado em (UTC): ' + gerado,
        '',
        'dados/                  uma tabela por arquivo, em JSON (todas as linhas)',
        'estrutura-do-banco/     alterações do banco, na ordem em que foram aplicadas',
        'arquivos-guardados.csv  lista de fotos e comprovantes guardados (os arquivos em si não vão no zip)',
        'resumo.json             contagem de linhas por tabela',
        '',
        'As senhas de acesso não fazem parte deste backup.',
        'Guarde este arquivo em local seguro: ele contém dados pessoais de jogadores e o financeiro dos campos.',
    ]))
open(saida, 'wb').write(zbuf.getvalue())

# Confere o zip gerado
with zipfile.ZipFile(saida) as z:
    assert z.testzip() is None
    n = sum(1 for x in z.namelist() if x.startswith('dados/'))
print(json.dumps({'ok': True, 'tabelas': n, 'linhas': total, 'arquivos_guardados': len(arquivos), 'alteracoes_do_banco': len(migracoes), 'bytes_zip': len(zbuf.getvalue()), 'gerado_em': gerado}))
