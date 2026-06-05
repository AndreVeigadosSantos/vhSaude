# T411 — Frontend Payment Button Implementation

**Status**: ✅ Concluído  
**Data**: 2026-06-05  
**Responsável**: Developer

---

## 📋 Objetivo

Implementar o botão "Pagar via Stripe Checkout" no frontend para permitir que pacientes iniciem o fluxo de pagamento após a conclusão de um atendimento.

---

## 🎯 Componentes Criados

### 1. **PaymentInitiation.tsx** 
**Localização**: `apps/frontend/src/pages/PaymentInitiation.tsx`

**Funcionalidades**:
- ✅ Exibe input de valor (R$)
- ✅ Mostra breakdown de comissão (20% VHSaude, 80% profissional)
- ✅ Valida valor > 0
- ✅ Chama `POST /api/payments/create-session` com {requestId, amount}
- ✅ Redireciona para Stripe Checkout via `window.location.href`
- ✅ Tratamento de erros com mensagens amigáveis
- ✅ Loading states
- ✅ Segurança: Bearer token no header

**Route**: `/payment/:requestId`

**Backend Dependencies**:
- POST `/api/payments/create-session` — Cria sessão Stripe Checkout
- Validações:
  - Professional tem `stripeAccountId` conectado
  - Amount > 0
  - Request existe e está em status `completed`

---

### 2. **RequestCard.tsx (Atualizado)**
**Localização**: `apps/frontend/src/components/RequestCard.tsx`

**Alterações**:
- ✅ Adicionado `useNavigate` hook
- ✅ Novo botão "💳 Pagar" que aparece quando:
  - `request.status === 'completed'` OU
  - `request.status === 'paid'`
- ✅ Clique navega para `/payment/:requestId`
- ✅ Estilo Indigo 600/700 para diferenciação visual

**Visual**:
```
Status: COMPLETED
├─ Confirmar (blue) — Removido após confirmação
├─ Realizado (green) — Removido após realização
├─ 💳 Pagar (indigo) — Novo! Ativa após realização
└─ 📱 Notificar WhatsApp (green)
```

---

## 🔄 Fluxo de Pagamento Completo

```
1. Profissional marca atendimento como REALIZADO
   ↓
2. Request status: pending → confirmed → completed
   ↓
3. RequestCard mostra botão "💳 Pagar"
   ↓
4. Paciente clica em "💳 Pagar"
   ↓
5. Navega para: /payment/{requestId}
   ↓
6. PaymentInitiation componente carrega
   ↓
7. Paciente insere valor (ex: R$ 100,00)
   ↓
8. Frontend chama: POST /api/payments/create-session
   Payload: {requestId: "xxx", amount: 100.00}
   ↓
9. Backend cria Stripe Checkout session
   - 20% commission (R$ 20,00) → VHSaude
   - 80% transfer (R$ 80,00) → Professional sub-account
   ↓
10. Resposta: {sessionId, url}
    ↓
11. Frontend: window.location.href = url
    (Redireciona para Stripe Checkout modal)
    ↓
12. Cliente preenche cartão em Stripe
    ↓
13. Stripe valida e cobra
    ↓
14. Success URL: /payment/success?session_id={...}&request_id={...}
    ↓
15. PaymentConfirmation.tsx carrega
    - Verifica status do pagamento
    - Mostra breakdown
    - 5-segundo countdown
    ↓
16. Redireciona para: /evaluate/{requestId}
    ↓
17. EvaluationForm.tsx carrega
    - Paciente avalia profissional (1-5 stars)
    - Envia POST /api/evaluations
    ↓
18. Sucesso → Dashboard
```

---

## 📦 Integração com App

### Routes Required

Adicione estas rotas no seu `App.tsx` ou router config:

```jsx
import PaymentInitiation from './pages/PaymentInitiation';
import PaymentConfirmation from './pages/PaymentConfirmation';
import EvaluationForm from './pages/EvaluationForm';

<Routes>
  {/* Existing routes... */}
  <Route path="/payment/:requestId" element={<PaymentInitiation />} />
  <Route path="/payment/success" element={<PaymentConfirmation />} />
  <Route path="/evaluate/:requestId" element={<EvaluationForm />} />
</Routes>
```

---

## 🔗 Stripe Configuration

**Backend already handles**:
- ✅ Stripe account creation (Express accounts)
- ✅ Connect onboarding flow
- ✅ Checkout session creation with transfer_data
- ✅ Webhook handling for payment.succeeded
- ✅ Automatic 80% transfer to professional

**Frontend needs**:
- ✅ Stripe.js for potential validation (optional, Checkout handles most)
- ✅ Environment variable: `REACT_APP_STRIPE_PUBLIC_KEY` (optional for advanced use)

**No additional Stripe setup needed** — Backend fully configured with:
- Atomic payment splits via `transfer_data`
- Automatic professional sub-account creation
- Webhook event handling

---

## 🧪 Testing Checklist

- [ ] User can navigate to `/payment/{requestId}`
- [ ] Payment form loads with empty input
- [ ] Commission breakdown displays correctly (20%/80%)
- [ ] Entering amount updates breakdown in real-time
- [ ] "Pagar com Cartão" button is disabled until amount > 0
- [ ] Clicking button calls backend with correct {requestId, amount}
- [ ] Error handling works (e.g., backend returns 400)
- [ ] Loading state shows "⏳ Abrindo Stripe..."
- [ ] On success, redirects to Stripe Checkout
- [ ] Stripe Checkout redirects to `/payment/success`
- [ ] PaymentConfirmation component loads and verifies payment
- [ ] 5-second countdown displays
- [ ] Auto-redirect to `/evaluate/{requestId}` after countdown
- [ ] EvaluationForm loads and is ready for rating

---

## 🐛 Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| Button doesn't appear | Request status not `completed` or `paid` | Check backend response for request status |
| "Erro ao processar pagamento" | Professional no `stripeAccountId` | Ensure professional completed Stripe onboarding |
| Blank form on load | Token missing from localStorage | Check auth/login flow |
| Amount validation error | Negative or zero amount | Enter amount > 0 |
| Stripe redirect fails | Wrong `success_url` in backend | Verify PaymentConfirmation route exists |

---

## 📝 Code References

- **PaymentInitiation**: [apps/frontend/src/pages/PaymentInitiation.tsx](../apps/frontend/src/pages/PaymentInitiation.tsx)
- **RequestCard Updated**: [apps/frontend/src/components/RequestCard.tsx](../apps/frontend/src/components/RequestCard.tsx)
- **Backend Endpoint**: [apps/backend/src/index.ts](../apps/backend/src/index.ts#L630) (POST /api/payments/create-session)
- **Schema**: [apps/backend/prisma/schema.prisma](../apps/backend/prisma/schema.prisma) (Payment model)

---

## ✅ Status

- [x] Frontend components created
- [x] Payment button integrated into RequestCard
- [x] Form validation
- [x] Error handling
- [x] Commission breakdown display
- [x] Stripe redirect flow
- [ ] Integration tests (next)
- [ ] E2E testing with Stripe test cards (next)

---

**Next Tasks**:
- T061: Backend evaluate endpoint (already implemented ✅)
- TEST-001: Unit tests
- TEST-002: Integration tests (including Stripe flow)

