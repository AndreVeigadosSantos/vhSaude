# Task 001 — VHSaude MVP Foundation

**Status**: 🔄 Em andamento
**Versão SDD**: 1.0
**Data**: 2026-05-24
**Squad**: PO ✅ → Architect ✅ → TechLead 🔄 → Developer ⏳ → QA ⏳ → (Security?) ⏳ → Ops ⏳

---

## 📋 Escopo MVP

- **Tipo**: Marketplace healthcare (profissionais de saúde ↔ pacientes).
- **Modelo de Negócio**: Comissão transacional (20% fixo VHSaude, 80% profissional).
- **Público Inicial**: São Paulo; 50-100 profissionais, 200-500 pacientes.
- **Timeline**: 12-16 semanas (Fase 0-1.5).
- **Stack Decidido**: React 18 + Node.js 18 + MySQL 8 + Stripe Connect + JWT RS256 + TOTP.

---

## 🎯 Regras de Negócio Core

### Atores & Permissões

| Ator | Permissões | Restrições |
|---|---|---|
| **Paciente** | Buscar profissionais, solicitar atendimento, avaliar | Sem acesso a dados alheios |
| **Profissional** | Cadastro, perfil público, receber solicitações, marcar realizado, visualizar pagamentos | Sem acesso a faturamento/admin |
| **Operação (Suporte)** | Validar COREN/CREFITO, resolver disputas | Sem acesso a dados clínicos (LGPD) |
| **Admin/Security** | Gerir profissionais, auditoria, relatórios | Sem escrita em dados sensíveis |

### Fluxo de Atendimento

1. **Busca**: Paciente busca profissional (filtros: cidade, especialidade, disponibilidade).
2. **Solicitação**: Paciente clica "Solicitar" → sistema gera link WhatsApp.
3. **Negociação**: Profissional e paciente negoceiam via WhatsApp (fora da plataforma).
4. **Confirmação**: Profissional marca "Confirmado" na plataforma.
5. **Realização**: Profissional marca "Realizado" + upload de foto comprovante.
6. **Pagamento**: Paciente paga → Stripe → comissão VHSaude + saldo profissional.
7. **Avaliação**: Paciente avalia profissional (1-5 stars).

### Compliance Crítica

- **LGPD**: PII (CPF, COREN, histórico) criptografados. Direito ao esquecimento.
- **COREN/CREFITO**: Validação obrigatória (manual + suporte na MVP).
- **Stripe Connect**: Comissão atômica. Sub-accounts por profissional.
- **Auditoria**: Append-only log. NENHUM UPDATE/DELETE em audit_log.
- **Segurança**: RBAC, OWASP Top 10, TLS 1.3, AES-256 PII.

---

## 🎯 Status Atual (2026-06-05)

### ✅ CONCLUÍDO:
- **COMM-001 [P1]** — WhatsApp Link Generation (T700-T703)
- **PAY-002 T414 [P1]** — Payment Confirmation + Redirect (PaymentConfirmation.tsx)
- **T062 [P1]** — EvaluationForm Component
- **Todos os endpoints API** (CRUD completo para profissionais, pacientes, requests, pagamentos, avaliações)
- **Criptografia PII** (AES-256-GCM para CPF e COREN)
- **Auditoria Imutável** (Append-only audit_log)
- **Rate Limiting** (Global + Sensitive routes)
- **COREN Validation** (Admin panel endpoints)
- **Stripe Connect** (Onboarding, Checkout Session, Webhooks)

### 🔄 PRÓXIMAS TAREFAS:
1. **T411 [P1]** — Frontend "Pagar via Stripe Checkout" button
2. **T061 [P1]** — POST /api/evaluations endpoint (evaluation storage)
3. **TEST-001/002** — Unit + Integration tests
4. **SEC-002** — OWASP/CWE Security Audit
5. **T911/T912** — E2E Integration tests

---

## 📊 Checklist de Tarefas Completadas

### Fase 0 - Foundation ✅
- [x] T013: Cache LRU para lista de profissionais
- [x] T014: Testes de cache
- [x] T040: Presigned URLs para S3
- [x] T042: MIME type validation
- [x] T043: Webhook trigger ao completar request
- [x] T044: Testes de upload

### Phase 1 - APIs & Endpoints ✅
- [x] T100-T105: Professional registration + CRUD
- [x] T110-T113: Patient registration + CRUD
- [x] T120-T125: Request CRUD + listing
- [x] T300-T305: COREN validation admin panel
- [x] T400-T405: Stripe Connect setup
- [x] T410: Stripe Checkout session creation
- [x] T412-T413: Payment status update + Stripe transfer
- [x] T414: Payment verification endpoint
- [x] T500-T504: PII encryption (AES-256)
- [x] T600-T604: Audit logging
- [x] T700-T703: WhatsApp link generation
- [x] T800-T804: Rate limiting

### Phase 1 - Frontend Components ✅
- [x] T200-T203: Professional dashboard
- [x] T210-T212: Patient dashboard
- [x] T062: Evaluation form
- [x] T414: Payment confirmation page
- [x] T701: RequestCard with WhatsApp button

### Phase 1 - Security ✅
- [x] SEC-001: AES-256-GCM encryption
- [x] Authentication: JWT RS256 + TOTP
- [x] RBAC: Role-based access control
- [x] Rate limiting: Global + strict routes
- [x] Helmet.js security headers
- [x] CORS configuration

---

## 📋 Estrutura de Pastas (vhSaude/)

```
vhSaude/
├── apps/
│   ├── backend/
│   │   ├── src/
│   │   │   ├── index.ts (main Express server)
│   │   │   └── services/
│   │   │       ├── whatsapp.service.ts
│   │   │       └── __tests__/
│   │   │           └── whatsapp.service.test.ts
│   │   └── prisma/
│   │       └── schema.prisma
│   └── frontend/
│       └── src/
│           ├── components/
│           │   └── RequestCard.tsx
│           └── pages/
│               ├── PaymentConfirmation.tsx
│               └── EvaluationForm.tsx
├── docs/
│   └── tasks.md (este arquivo)
└── .git/
```

---

## 🚀 Próximos Passos Imediatos

### Prioridade P1 (Bloqueadores):
1. **T411**: Frontend button "Pagar" (opens Stripe Checkout)
2. **T061**: Backend endpoint POST /api/evaluations (store evaluations)
3. **T060**: Evaluations table schema (if not using existing)

### Prioridade P2:
1. **TEST-001**: Unit tests (backend)
2. **TEST-002**: Integration tests (API)
3. **SEC-002**: OWASP/CWE audit

---

**Repositório**: vhSaude/ (GitHub-ready)  
**Última atualização**: 2026-06-05  
**Responsável**: Developer Squad
