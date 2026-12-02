# AFYA GTA — Operação Confra

Aplicação web responsiva para missão fotográfica da confraternização, com área individual por QR Code e painel administrativo protegido por Microsoft Entra ID.

## Arquitetura

- **Frontend:** React, Vite e TypeScript.
- **Backend:** Node.js, Express e TypeScript.
- **Banco de dados de produção:** Azure SQL.
- **Arquivos:** Azure Blob Storage privado.
- **Autenticação RH:** Microsoft Entra ID.
- **Hospedagem sugerida:** Azure Static Web Apps para o frontend e Azure Functions/Container Apps para a API.

O backend possui um **store em memória somente para desenvolvimento/testes**. Ele é identificado no endpoint `/api/health` e não deve ser usado em produção. Esta versão ainda não grava no Azure SQL nem publica Blobs automaticamente até as credenciais serem configuradas.

## Pontuação

1. Primeira cena aprovada: 10 pontos.
2. Cada cena aprovada adicional: 2 pontos.
3. Todas as oito cenas aprovadas: bônus de 20 pontos.

Exemplo: oito cenas aprovadas = 10 + 7×2 + 20 = 44 pontos.
A pontuação é calculada centralmente pelo backend a partir das evidências ativas aprovadas.

## Desenvolvimento local

```bash
cp .env.example .env
npm install
npm run dev
```

- Frontend: http://localhost:5173
- API: http://localhost:7071
- RH: http://localhost:5173/admin
- Demonstração do colaborador: http://localhost:5173/demo
- Demonstração solicitada por parâmetro: http://localhost:5173/?demo=colaborador
- QR Code da demonstração: `frontend/public/demo-qr.svg`

## Testes

```bash
npm test
npm run build
```

## Configuração necessária em produção

1. Criar Azure SQL e executar `database/schema.sql` e `database/seed.sql`.
2. Criar uma conta e contêiner privado no Azure Blob Storage.
3. Criar um registro de aplicativo no Microsoft Entra ID para o RH.
4. Configurar a API para validar a audiência, emissor e JWKS do tenant.
5. Preencher todas as variáveis de `.env.example`.
6. Cadastrar aproximadamente 60 agentes por meio do painel RH e gerar seus QR Codes.
7. Habilitar CORS da URL publicada no frontend.
8. Usar HTTPS e um armazenamento persistente para evidências.

Os nomes reais não são usados no ranking. Apenas codinomes são públicos.