# Claupy
## Rodar
1. Instale o Node.js 18 ou superior.
2. Copie `.env.example` para `.env` e defina `ADMIN_PASSWORD`.
3. `npm start`. Site: http://localhost:3000. Painel: http://localhost:3000/admin
4. No painel, em Configurações, informe WhatsApp e e-mail.

Abrir o `public/index.html` direto no navegador mostra só o visual; formulários precisam do servidor.

## Mercado Pago
1. Em mercadopago.com.br/developers, crie uma aplicação (Checkout Pro).
2. Ponha o Access Token em `MP_ACCESS_TOKEN` (comece pelo de teste). Nunca o coloque em `public/`.
3. Em Webhooks, cadastre `https://SEU-DOMINIO/api/webhook`, evento Pagamentos, e copie a assinatura secreta para `MP_WEBHOOK_SECRET`.
4. Para Pix, a conta precisa ter uma chave Pix cadastrada.
5. Teste com contas e cartões de teste antes de usar o token de produção. O saldo da conta Mercado Pago pode aparecer como opção no checkout.

## Publicar
Precisa de hospedagem que rode Node (VPS, Render, Railway). Hospedagem só de HTML não serve.
- Envie os arquivos, comando de início `npm start`.
- Configure as variáveis do `.env` no painel da hospedagem, com `BASE_URL=https://seudominio.com.br` e `TRUST_PROXY=1`.
- Use **disco persistente** e aponte `DATA_DIR` para ele; sem isso os dados se perdem a cada publicação.
- Domínio: registre (ex.: registro.br), adicione-o na hospedagem, crie os registros DNS indicados e ative HTTPS.
- Faça cópia periódica de `data/db.json`.

## Limites desta versão
- Manutenção é cobrada avulsa; não há assinatura recorrente automática.
- Banco em arquivo JSON, para um único servidor.
- Um só administrador; reiniciar o servidor encerra a sessão.
