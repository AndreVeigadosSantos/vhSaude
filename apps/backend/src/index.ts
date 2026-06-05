import crypto from 'crypto';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import speakeasy from 'speakeasy';
import QRCode from 'qrcode';
import Stripe from 'stripe';
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import rateLimit from 'express-rate-limit';
import { LRUCache } from 'lru-cache';

dotenv.config();

const prisma = new PrismaClient();
export const app = express();
const port = process.env.PORT || 3001;

// Inicialização do Stripe
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', { apiVersion: '2023-10-16' });

// Configuração AWS S3
const s3Client = new S3Client({
  region: process.env.AWS_REGION || 'us-east-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
  },
});
const BUCKET_NAME = process.env.AWS_S3_BUCKET || 'vhsaude-comprovantes';

// Chaves RS256 - Devem ser carregadas do AWS Secrets Manager ou variáveis de ambiente seguras
const PRIVATE_KEY = process.env.JWT_PRIVATE_KEY?.replace(/\\n/g, '\n');
const PUBLIC_KEY = process.env.JWT_PUBLIC_KEY?.replace(/\\n/g, '\n');

// Configuração de Criptografia PII (AES-256-GCM)
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'; // 32 bytes hex
const ALGORITHM = 'aes-256-gcm';

const encrypt = (text: string): Buffer => {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(ALGORITHM, Buffer.from(ENCRYPTION_KEY, 'hex'), iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]);
};

const decrypt = (data: Buffer): string => {
  const iv = data.subarray(0, 16);
  const tag = data.subarray(16, 32);
  const encryptedText = data.subarray(32);
  const decipher = crypto.createDecipheriv(ALGORITHM, Buffer.from(ENCRYPTION_KEY, 'hex'), iv);
  decipher.setAuthTag(tag);
  return decipher.update(encryptedText) + decipher.final('utf8');
};

// T013: Cache em memory LRU para lista de profissionais (1h TTL)
const professionalSearchCache = new LRUCache<string, any>({
  max: 500, // Armazena até 500 combinações de filtros/páginas
  ttl: 1000 * 60 * 60, // 1 hora de vida útil
});

// --- AUD-001: Auditoria Imutável Helper ---
const createAuditLog = async (params: {
  userId?: string;
  resourceType: string;
  resourceId: string;
  action: 'CREATE' | 'UPDATE' | 'READ' | 'DELETE';
  oldValue?: any;
  newValue?: any;
  ipAddress?: string;
}) => {
  return prisma.auditLog.create({
    data: params
  });
};

// Segurança: Configuração robusta do Helmet e CORS
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'"],
      upgradeInsecureRequests: [],
    },
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  },
}));

// --- RES-001: Rate Limiting & Abuse Protection ---

// T800: Global Rate Limiter (100 req / 15 min)
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

// T801 & T802: Sensitive Routes Limiter (5 req / 1 min + Admin Whitelist)
const strictLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a minute.' },
  skip: (req: any) => req.user?.role === 'ADMIN' || process.env.NODE_ENV === 'test',
});

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(globalLimiter);
app.use(express.json());

// Middleware de Autenticação
export const authenticateJWT = (req: any, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !PUBLIC_KEY) {
    return res.status(401).json({ error: 'Unauthorized or keys not configured' });
  }

  const token = authHeader.split(' ')[1];

  jwt.verify(token, PUBLIC_KEY, { algorithms: ['RS256'] }, (err: any, decoded: any) => {
    if (err) return res.status(403).json({ error: 'Forbidden' });
    req.user = decoded;
    next();
  });
};

// --- API-PAT-001: Endpoints de Paciente ---

// T110 & T113: Registro de Paciente com Validações
app.post('/api/patients/register', strictLimiter, async (req: Request, res: Response) => {
  const { email, password, name, phone } = req.body;

  if (!email || !password || !name) {
    return res.status(400).json({ error: 'Missing required fields: email, password, name' });
  }

  // Validação básica de email
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    return res.status(400).json({ error: 'Invalid email format' });
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 12);
    const user = await prisma.patient.create({
      data: { email, name, phone, password: hashedPassword }
    });

    await createAuditLog({
      resourceType: 'patient',
      resourceId: user.id,
      action: 'CREATE',
      newValue: { email, name, phone },
      ipAddress: req.ip
    });

    res.status(201).json({ id: user.id });
  } catch (error: any) {
    if (error.code === 'P2002') return res.status(400).json({ error: 'Email already exists' });
    res.status(500).json({ error: 'Registration failed' });
  }
});

// T111: Visualizar Perfil do Paciente
app.get('/api/patients/:id', authenticateJWT, async (req: any, res: Response) => {
  const { id } = req.params;

  if (req.user.sub !== id) {
    return res.status(403).json({ error: 'Forbidden: You can only view your own profile' });
  }

  try {
    const patient = await prisma.patient.findUnique({
      where: { id },
      select: { id: true, name: true, email: true, phone: true, createdAt: true }
    });
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    res.json(patient);
  } catch (error) {
    res.status(500).json({ error: 'Fetch failed' });
  }
});

// T112: Atualizar Perfil do Paciente
app.patch('/api/patients/:id', authenticateJWT, async (req: any, res: Response) => {
  const { id } = req.params;
  const { name, phone } = req.body;

  if (req.user.sub !== id) {
    return res.status(403).json({ error: 'Forbidden: You can only update your own profile' });
  }

  try {
    const current = await prisma.patient.findUnique({ where: { id } });
    if (!current) return res.status(404).json({ error: 'Patient not found' });

    const updated = await prisma.patient.update({
      where: { id },
      data: { ...(name && { name }), ...(phone && { phone }) },
      select: { id: true, name: true, email: true, phone: true }
    });

    await createAuditLog({
      userId: req.user.sub,
      resourceType: 'patient',
      resourceId: id,
      action: 'UPDATE',
      oldValue: { name: current.name, phone: current.phone },
      newValue: { name: updated.name, phone: updated.phone },
      ipAddress: req.ip
    });

    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Update failed' });
  }
});

// --- API-PROF-001: Endpoints de Profissional ---

// T100: Registro de Profissional (incluindo T104 e T105)
app.post('/api/professionals/register', strictLimiter, async (req: Request, res: Response) => {
  const { email, password, name, cpf, coren, specialties, city, photoUrl, phone } = req.body;
  if (!email || !password || !name || !cpf || !coren || !specialties || !city) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 12);
    const cpfEncrypted = encrypt(cpf);
    const corenEncrypted = encrypt(coren);

    const professional = await prisma.professional.create({
      data: {
        email,
        password: hashedPassword,
        name,
        cpfEncrypted,
        corenEncrypted,
        photoUrl,
        phone,
        specialties,
        city,
        status: 'PENDING'
      }
    });

    await createAuditLog({
      resourceType: 'professional',
      resourceId: professional.id,
      action: 'CREATE',
      newValue: { email, name, specialties, city },
      ipAddress: req.ip
    });

    // Invalida o cache de busca quando um novo profissional entra
    professionalSearchCache.clear();

    res.status(201).json({ id: professional.id, status: professional.status });
  } catch (error: any) {
    if (error.code === 'P2002') return res.status(400).json({ error: 'Email already exists' });
    res.status(500).json({ error: 'Failed to register professional' });
  }
});

// T103: Busca com Filtros e Paginação
app.get('/api/professionals', async (req: Request, res: Response) => {
  const { city, specialty, page = '1', limit = '10' } = req.query;
  const skip = (Number(page) - 1) * Number(limit);
  const take = Number(limit);

  try {
    // T013: Verifica se o resultado já está no cache
    const cacheKey = `search:${city}:${specialty}:${page}:${limit}`;
    const cachedResponse = professionalSearchCache.get(cacheKey);
    if (cachedResponse) {
      return res.json(cachedResponse);
    }

    const where: any = { status: 'APPROVED' };
    if (city) where.city = String(city);
    if (specialty) where.specialties = { contains: String(specialty) };

    const [professionals, total] = await Promise.all([
      prisma.professional.findMany({
        where,
        skip,
        take,
        select: { 
          id: true, 
          name: true, 
          specialties: true, 
          city: true, 
          status: true, 
          photoUrl: true,
          evaluations: { select: { rating: true } }
        }
      }),
      prisma.professional.count({ where })
    ]);

    // Mapeia para incluir a média de rating no resultado da lista
    const formatted = professionals.map(p => {
      const totalRating = p.evaluations.reduce((acc, curr) => acc + curr.rating, 0);
      const averageRating = p.evaluations.length > 0 ? totalRating / p.evaluations.length : 0;
      return {
        ...p,
        averageRating,
        evaluationsCount: p.evaluations.length,
        evaluations: undefined // Remove os dados brutos para economizar banda
      };
    });

    const finalResponse = { data: formatted, meta: { total, page: Number(page), limit: Number(limit) } };
    
    professionalSearchCache.set(cacheKey, finalResponse);
    res.json(finalResponse);
  } catch (error) {
    res.status(500).json({ error: 'Search failed' });
  }
});

// T101: Visualizar Perfil
app.get('/api/professionals/:id', async (req: Request, res: Response) => {
  try {
    const prof = await prisma.professional.findUnique({
      where: { id: req.params.id },
      select: { 
        id: true, 
        name: true, 
        email: true, 
        specialties: true, 
        city: true, 
        status: true, 
        createdAt: true,
        evaluations: { select: { rating: true, comment: true, createdAt: true } }
      }
    });
    if (!prof) return res.status(404).json({ error: 'Not found' });

    // T063: Calcular média de avaliações em tempo real
    const totalRating = prof.evaluations.reduce((acc, curr) => acc + curr.rating, 0);
    const averageRating = prof.evaluations.length > 0 ? totalRating / prof.evaluations.length : 0;

    res.json({ ...prof, averageRating });
  } catch (error) {
    res.status(500).json({ error: 'Fetch failed' });
  }
});

// T102: Atualizar Perfil
app.patch('/api/professionals/:id', authenticateJWT, async (req: any, res: Response) => {
  const { id } = req.params;
  const { name, specialties, city } = req.body;

  // Segurança: Garante que o profissional só edite o próprio perfil
  if (req.user.sub !== id) {
    return res.status(403).json({ error: 'Forbidden: You can only update your own profile' });
  }

  try {
    const current = await prisma.professional.findUnique({ where: { id } });
    if (!current) return res.status(404).json({ error: 'Professional not found' });

    const updatedProfessional = await prisma.professional.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(specialties && { specialties }),
        ...(city && { city }),
      },
      select: { id: true, name: true, email: true, specialties: true, city: true, status: true }
    });

    await createAuditLog({
      userId: req.user.sub,
      resourceType: 'professional',
      resourceId: id,
      action: 'UPDATE',
      oldValue: { name: current.name, specialties: current.specialties, city: current.city },
      newValue: { name: updatedProfessional.name, specialties: updatedProfessional.specialties, city: updatedProfessional.city },
      ipAddress: req.ip
    });

    // Invalida o cache ao atualizar dados do profissional
    professionalSearchCache.clear();

    res.json(updatedProfessional);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// --- API-REQ-001: Endpoints de Solicitação (Requests) ---

// Helper: Validar telefone brasileiro
const isValidBrazilianPhone = (phone: string): boolean => {
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.length !== 11) return false;
  const validDDD = /^(11|12|13|14|15|16|17|18|19|21|22|24|27|28|31|32|33|34|35|37|38|41|42|43|44|45|46|47|48|49|51|53|54|55|61|62|64|67|68|69|82|83|84|86|87|88|89|92|93|94|97|98|99)/.test(cleaned);
  return validDDD;
};

// Helper: Gerar link WhatsApp
const generateWhatsAppLink = (professional: any, patient: any, request: any): string => {
  const phone = professional.phone?.replace(/\D/g, '');
  
  if (!phone) {
    throw new Error('Professional phone not found');
  }

  if (!isValidBrazilianPhone(phone)) {
    throw new Error(`Invalid Brazilian phone format: ${phone}`);
  }

  const message = `Olá! Tenho uma solicitação de atendimento para você.

Paciente: ${patient.name}
Solicitação ID: ${request.id}

Por favor, confirme sua disponibilidade.

Acesse: https://vhsaude.com/requests/${request.id}`;

  const encodedMessage = encodeURIComponent(message);
  return `https://wa.me/55${phone}?text=${encodedMessage}`;
};

// T120: Criar Solicitação
app.post('/api/requests', authenticateJWT, strictLimiter, async (req: any, res: Response) => {
  const { professionalId } = req.body;
  const patientId = req.user.sub;

  try {
    const professional = await prisma.professional.findUnique({ where: { id: professionalId } });
    if (!professional || professional.status !== 'APPROVED') {
      return res.status(400).json({ error: 'Professional not available' });
    }

    const request = await prisma.request.create({
      data: {
        professionalId,
        patientId,
        status: 'pending'
      }
    });

    res.status(201).json(request);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create request' });
  }
});

// T702: Gerar Link WhatsApp para Notificação
/**
 * POST /api/requests/generate-wa-link
 * 
 * Gera um link WhatsApp pré-formatado com mensagem para notificar
 * profissional de uma nova solicitação de atendimento.
 * 
 * Body: { requestId: string }
 * Response: { waLink: string }
 */
app.post('/api/requests/generate-wa-link', authenticateJWT, async (req: any, res: Response) => {
  const { requestId } = req.body;

  if (!requestId) {
    return res.status(400).json({ error: 'Missing requestId' });
  }

  try {
    // Buscar solicitação com profissional e paciente
    const request = await prisma.request.findUnique({
      where: { id: requestId },
      include: {
        professional: { select: { id: true, phone: true, name: true } },
        patient: { select: { id: true, name: true } }
      }
    });

    if (!request) {
      return res.status(404).json({ error: 'Request not found' });
    }

    // Validar que usuário é paciente ou profissional da solicitação
    if (request.patientId !== req.user.sub && request.professionalId !== req.user.sub) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    // Gerar link WhatsApp
    const waLink = generateWhatsAppLink(
      request.professional,
      request.patient,
      request
    );

    // Log de auditoria
    await createAuditLog({
      userId: req.user.sub,
      resourceType: 'Request',
      resourceId: request.id,
      action: 'READ',
      ipAddress: req.ip
    });

    res.json({ waLink });
  } catch (error: any) {
    if (error.message.includes('Professional phone not found') || error.message.includes('Invalid Brazilian phone')) {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: 'Failed to generate WhatsApp link' });
  }
});

// T121: Detalhe da Solicitação
app.get('/api/requests/:id', authenticateJWT, async (req: any, res: Response) => {
  try {
    const request = await prisma.request.findUnique({
      where: { id: req.params.id },
      include: {
        professional: { select: { id: true, name: true, email: true } },
        patient: { select: { id: true, name: true, email: true, phone: true } }
      }
    });

    if (!request) return res.status(404).json({ error: 'Request not found' });
    
    if (request.patientId !== req.user.sub && request.professionalId !== req.user.sub) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    res.json(request);
  } catch (error) {
    res.status(500).json({ error: 'Fetch failed' });
  }
});

// T122: Profissional Confirma
app.patch('/api/requests/:id/confirm', authenticateJWT, async (req: any, res: Response) => {
  try {
    const request = await prisma.request.findUnique({ where: { id: req.params.id } });
    
    if (!request) return res.status(404).json({ error: 'Not found' });
    if (request.professionalId !== req.user.sub) return res.status(403).json({ error: 'Forbidden' });

    const updated = await prisma.request.update({
      where: { id: req.params.id },
      data: { status: 'confirmed' }
    });

    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Update failed' });
  }
});

// T123: Profissional Marca Realizado
app.patch('/api/requests/:id/complete', authenticateJWT, async (req: any, res: Response) => {
  const { photoUrl } = req.body;

  try {
    const request = await prisma.request.findUnique({ where: { id: req.params.id } });
    
    if (!request) return res.status(404).json({ error: 'Not found' });
    if (request.professionalId !== req.user.sub) return res.status(403).json({ error: 'Forbidden' });
    if (request.status !== 'confirmed') return res.status(400).json({ error: 'Request must be confirmed first' });

    // T043: Webhook trigger manual - Criar registro de pagamento ao completar
    const [updated] = await prisma.$transaction([
      prisma.request.update({
        where: { id: req.params.id },
        data: { status: 'completed', photoUrl }
      }),
      prisma.payment.create({
        data: {
          requestId: req.params.id,
          amount: 0, // Valor será definido no checkout
          commission: 0,
          stripeSessionId: `pending-${req.params.id}-${Date.now()}`,
          status: 'pending'
        }
      })
    ]);

    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Update failed' });
  }
});

// T124 & T125: Listar solicitações
app.get('/api/requests', authenticateJWT, async (req: any, res: Response) => {
  const userId = req.user.sub;

  try {
    const requests = await prisma.request.findMany({
      where: {
        OR: [{ professionalId: userId }, { patientId: userId }]
      },
      include: { professional: { select: { id: true, name: true, specialties: true, phone: true, photoUrl: true } }, patient: { select: { name: true } } },
      orderBy: { createdAt: 'desc' }
    });

    res.json(requests);
  } catch (error) {
    res.status(500).json({ error: 'Fetch failed' });
  }
});

// --- S3 Upload: T040 & T042 ---

// T040: Gerar Presigned URL para Upload (Público para Onboarding)
app.post('/api/uploads/presigned-url', strictLimiter, async (req: any, res: Response) => {
  const { fileName, fileType } = req.body;

  // T042: Validação de MIME type (PNG, JPG apenas)
  const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg'];
  if (!allowedTypes.includes(fileType)) {
    return res.status(400).json({ error: 'Only PNG and JPG images are allowed' });
  }

  try {
    const fileKey = `uploads/${Date.now()}-${fileName}`;
    
    const command = new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: fileKey,
      ContentType: fileType,
    });

    // URL válida por 15 minutos para o upload
    const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 900 });

    res.json({
      uploadUrl,
      fileUrl: `https://${BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/${fileKey}`,
      fileKey
    });
  } catch (error) {
    console.error('S3 Presigned URL error:', error);
    res.status(500).json({ error: 'Failed to generate upload URL' });
  }
});

// --- PAY-001 & PAY-002: Stripe Connect Integration ---

// T402: Onboarding do Profissional no Stripe
app.post('/api/professionals/stripe-onboarding', authenticateJWT, async (req: any, res: Response) => {
  try {
    const prof = await prisma.professional.findUnique({ where: { id: req.user.sub } });
    if (!prof) return res.status(404).json({ error: 'Professional not found' });

    let stripeAccountId = prof.stripeAccountId;

    if (!stripeAccountId) {
      const account = await stripe.accounts.create({ type: 'express' });
      stripeAccountId = account.id;
      await prisma.professional.update({
        where: { id: prof.id },
        data: { stripeAccountId }
      });
    }

    const accountLink = await stripe.accountLinks.create({
      account: stripeAccountId,
      refresh_url: `${process.env.FRONTEND_URL}/dashboard/stripe-callback`,
      return_url: `${process.env.FRONTEND_URL}/dashboard/stripe-callback`,
      type: 'account_onboarding',
    });

    res.json({ url: accountLink.url });
  } catch (error) {
    res.status(500).json({ error: 'Stripe onboarding failed' });
  }
});

// T410: Criar Sessão de Checkout para o Paciente
app.post('/api/payments/create-session', authenticateJWT, strictLimiter, async (req: any, res: Response) => {
  const { requestId, amount } = req.body; // amount em euros/reais (ex: 50.00)

  try {
    const requestData = await prisma.request.findUnique({
      where: { id: requestId },
      include: { professional: true }
    });

    if (!requestData || !requestData.professional.stripeAccountId) {
      return res.status(400).json({ error: 'Invalid request or professional not connected to Stripe' });
    }

    const amountCents = Math.round(amount * 100);
    const commissionCents = Math.round(amountCents * 0.20); // 20% fixo

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [{
        price_data: {
          currency: 'eur',
          product_data: { name: `Atendimento VHSaude - ${requestData.professional.name}` },
          unit_amount: amountCents,
        },
        quantity: 1,
      }],
      mode: 'payment',
      payment_intent_data: {
        transfer_data: {
          destination: requestData.professional.stripeAccountId,
          amount: amountCents - commissionCents, // Repassa 80%
        },
      },
      success_url: `${process.env.FRONTEND_URL}/payment/success?session_id={CHECKOUT_SESSION_ID}&request_id=${requestId}`,
      cancel_url: `${process.env.FRONTEND_URL}/payment/cancel`,
    });

    await prisma.payment.create({
      data: {
        requestId,
        amount: amountCents,
        commission: commissionCents,
        stripeSessionId: session.id,
        status: 'pending'
      }
    });

    res.json({ sessionId: session.id, url: session.url });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create payment session' });
  }
});

/**
 * T414: Verificar Status de Pagamento via Session ID
 * 
 * GET /api/payments/verify-session?session_id=xxx&request_id=yyy
 * 
 * Verifica o status do pagamento baseado no Stripe session ID
 * Usado para confirmar pagamento após Stripe Checkout
 */
app.get('/api/payments/verify-session', authenticateJWT, async (req: any, res: Response) => {
  const { session_id, request_id } = req.query;

  if (!session_id || !request_id) {
    return res.status(400).json({ error: 'Missing session_id or request_id' });
  }

  try {
    // Validar que usuário é o paciente da solicitação
    const request = await prisma.request.findUnique({
      where: { id: request_id as string },
      include: { patient: true }
    });

    if (!request) {
      return res.status(404).json({ error: 'Request not found' });
    }

    if (request.patientId !== req.user.sub) {
      return res.status(403).json({ error: 'Forbidden: You can only verify your own payments' });
    }

    // Buscar pagamento no banco
    const payment = await prisma.payment.findFirst({
      where: {
        stripeSessionId: session_id as string,
        requestId: request_id as string
      }
    });

    if (!payment) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    // Se já foi completado, retornar status
    if (payment.status === 'completed') {
      return res.json({
        status: 'completed',
        amount: payment.amount,
        commission: payment.commission,
        stripePaymentId: payment.stripePaymentId,
        stripeTransferId: payment.stripeTransferId,
        createdAt: payment.createdAt
      });
    }

    // Verificar status na Stripe
    try {
      const session = await stripe.checkout.sessions.retrieve(session_id as string);

      if (session.payment_status === 'paid') {
        // T412: Atualizar status do pagamento no banco
        const updatedPayment = await prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: 'completed',
            stripePaymentId: session.payment_intent as string
          }
        });

        // T413: Atualizar status da solicitação
        await prisma.request.update({
          where: { id: request_id as string },
          data: { status: 'paid' }
        });

        // Log de auditoria
        await createAuditLog({
          userId: req.user.sub,
          resourceType: 'Payment',
          resourceId: payment.id,
          action: 'UPDATE',
          oldValue: { status: 'pending' },
          newValue: { status: 'completed' },
          ipAddress: req.ip
        });

        return res.json({
          status: 'completed',
          amount: updatedPayment.amount,
          commission: updatedPayment.commission,
          stripePaymentId: updatedPayment.stripePaymentId,
          stripeTransferId: updatedPayment.stripeTransferId,
          createdAt: updatedPayment.createdAt
        });
      } else if (session.payment_status === 'unpaid') {
        return res.json({
          status: 'pending',
          message: 'Pagamento ainda está sendo processado'
        });
      } else {
        return res.status(400).json({
          status: 'failed',
          error: 'Pagamento não foi completado'
        });
      }
    } catch (stripeError) {
      // Se erro na Stripe, retornar status anterior do banco
      return res.json({
        status: payment.status,
        amount: payment.amount,
        commission: payment.commission
      });
    }
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to verify payment session' });
  }
});


// T404 & T412: Webhook do Stripe
app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), async (req: Request, res: Response) => {
  const sig = req.headers['stripe-signature'] as string;
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET || '');
  } catch (err: any) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    
    const payment = await prisma.payment.findUnique({
      where: { stripeSessionId: session.id }
    });

    if (payment) {
      await prisma.$transaction([
        prisma.payment.update({
          where: { id: payment.id },
          data: { status: 'completed', stripePaymentId: session.payment_intent as string }
        }),
        prisma.request.update({
          where: { id: payment.requestId },
          data: { status: 'paid' }
        })
      ]);
    }
  }

  res.json({ received: true });
});

// Endpoint de Cancelamento de Solicitação (Request)
app.patch('/api/requests/:id/cancel', authenticateJWT, async (req: any, res: Response) => {
  const { id } = req.params;
  const { reason } = req.body;
  const userId = req.user.sub;

  try {
    const request = await prisma.request.findUnique({
      where: { id },
    });

    if (!request) return res.status(404).json({ error: 'Request not found' });

    const isPatient = request.patientId === userId;
    const isProfessional = request.professionalId === userId;

    if (!isPatient && !isProfessional) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    // Conforme business.md: Profissional deve prover justificativa se o status for 'confirmed'
    if (isProfessional && request.status === 'confirmed' && !reason) {
      return res.status(400).json({ error: 'Reason is required for professional cancellation after confirmation' });
    }

    const updated = await prisma.request.update({
      where: { id },
      data: {
        status: 'cancelled',
        cancelReason: reason || null,
      },
    });

    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Cancellation failed' });
  }
});

// --- API-EVAL-001: Endpoints de Avaliação (US-007) ---

// T061: Implementar endpoint POST /api/evaluations
app.post('/api/evaluations', authenticateJWT, async (req: any, res: Response) => {
  const { requestId, rating, comment } = req.body;
  const patientId = req.user.sub;

  if (!requestId || !rating) {
    return res.status(400).json({ error: 'Missing requestId or rating' });
  }

  try {
    const requestData = await prisma.request.findUnique({
      where: { id: requestId },
      include: { evaluation: true }
    });

    if (!requestData) return res.status(404).json({ error: 'Request not found' });
    if (requestData.patientId !== patientId) return res.status(403).json({ error: 'Forbidden' });
    if (requestData.status !== 'completed' && requestData.status !== 'paid') {
      return res.status(400).json({ error: 'Service not yet completed' });
    }
    if (requestData.evaluation) return res.status(400).json({ error: 'Already evaluated' });

    const evaluation = await prisma.evaluation.create({
      data: {
        rating: Number(rating),
        comment,
        requestId,
        patientId,
        professionalId: requestData.professionalId
      }
    });

    res.status(201).json(evaluation);
  } catch (error) {
    res.status(500).json({ error: 'Evaluation failed' });
  }
});

// --- COREN-001: Admin Panel para Validação COREN (T300-T305) ---

// T300 & T301: Listar profissionais pendentes e Aprovar
app.get('/api/admin/professionals/pending', authenticateJWT, strictLimiter, async (req: any, res: Response) => {
  try {
    const pending = await prisma.professional.findMany({
      where: { status: 'PENDING' },
      select: {
        id: true,
        name: true,
        email: true,
        specialties: true,
        city: true,
        createdAt: true
      }
    });
    res.json(pending);
  } catch (error) {
    res.status(500).json({ error: 'Fetch pending professionals failed' });
  }
});

app.post('/api/admin/coren-validations/approve/:id', authenticateJWT, strictLimiter, async (req: any, res: Response) => {
  const { id } = req.params;
  const adminId = req.user.sub;

  try {
    await prisma.$transaction([
      prisma.professional.update({
        where: { id },
        data: { status: 'APPROVED' }
      }),
      prisma.corenValidation.create({
        data: { professionalId: id, adminId, status: 'APPROVED' }
      })
    ]);

    await createAuditLog({
      userId: adminId,
      resourceType: 'professional',
      resourceId: id,
      action: 'UPDATE',
      oldValue: { status: 'PENDING' },
      newValue: { status: 'APPROVED' },
      ipAddress: req.ip
    });

    // T304: Mock de envio de email
    console.log(`[Email Mock] Profissional ${id} aprovado.`);
    res.json({ message: 'Professional approved' });
  } catch (error) {
    res.status(500).json({ error: 'Approval failed' });
  }
});

// T302 & T303: Rejeitar COREN
app.post('/api/admin/coren-validations/reject/:id', authenticateJWT, strictLimiter, async (req: any, res: Response) => {
  const { id } = req.params;
  const { reason } = req.body;
  const adminId = req.user.sub;

  if (!reason) return res.status(400).json({ error: 'Reason required for rejection' });

  try {
    await prisma.$transaction([
      prisma.professional.update({
        where: { id },
        data: { status: 'REJECTED' }
      }),
      prisma.corenValidation.create({
        data: { professionalId: id, adminId, status: 'REJECTED', reason }
      })
    ]);

    await createAuditLog({
      userId: adminId,
      resourceType: 'professional',
      resourceId: id,
      action: 'UPDATE',
      oldValue: { status: 'PENDING' },
      newValue: { status: 'REJECTED', reason },
      ipAddress: req.ip
    });

    // T304: Mock de envio de email
    console.log(`[Email Mock] Profissional ${id} rejeitado. Motivo: ${reason}`);
    res.json({ message: 'Professional rejected' });
  } catch (error) {
    res.status(500).json({ error: 'Rejection failed' });
  }
});

// T603: Relatório de Auditoria para Admin
app.get('/api/admin/audit-log', authenticateJWT, strictLimiter, async (req: any, res: Response) => {
  const { resourceType, days = '7' } = req.query;
  const dateThreshold = new Date();
  dateThreshold.setDate(dateThreshold.getDate() - Number(days));

  try {
    const logs = await prisma.auditLog.findMany({
      where: {
        ...(resourceType && { resourceType: String(resourceType) }),
        timestamp: { gte: dateThreshold }
      },
      orderBy: { timestamp: 'desc' }
    });
    res.json(logs);
  } catch (error) {
    res.status(500).json({ error: 'Fetch audit log failed' });
  }
});

// --- Fim API-PROF-001 ---

app.post('/api/auth/login', strictLimiter, async (req: Request, res: Response) => {
  const { email, password } = req.body;

  if (!PRIVATE_KEY) return res.status(500).json({ error: 'Security keys missing' });

  try {
    const patient = await prisma.patient.findUnique({ where: { email } });
    const professional = await prisma.professional.findUnique({ where: { email } });
    const user = patient || professional;

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // TOTP é obrigatório para profissionais
    if (professional) {
      if (professional.totpEnabled) {
        return res.json({ requires2FA: true, userId: user.id });
      }
      // Se não estiver habilitado, obriga o setup inicial (Mandatory MFA)
      return res.json({ requires2FASetup: true, userId: user.id });
    }

    const token = jwt.sign(
      { sub: user.id, email: user.email },
      PRIVATE_KEY,
      { algorithm: 'RS256', expiresIn: '2h' }
    );

    res.json({ token });
  } catch (error) {
    res.status(500).json({ error: 'Login service error' });
  }
});

// Endpoints TOTP
app.post('/api/auth/totp/setup', authenticateJWT, async (req: any, res) => {
  try {
    const secret = speakeasy.generateSecret({ name: `VHSaude (${req.user.email})` });
    
    await prisma.professional.update({
      where: { id: req.user.sub },
      data: { totpSecret: secret.base32 }
    });

    const qrCodeUrl = await QRCode.toDataURL(secret.otpauth_url!);
    res.json({ qrCodeUrl, secret: secret.base32 });
  } catch (error) {
    res.status(500).json({ error: 'Failed to setup TOTP' });
  }
});

app.post('/api/auth/totp/verify', async (req, res) => {
  const { userId, token } = req.body;

  try {
    const professional = await prisma.professional.findUnique({ where: { id: userId } });
    if (!professional || !professional.totpSecret || !PRIVATE_KEY) {
      return res.status(400).json({ error: 'Invalid request' });
    }

    const verified = speakeasy.totp.verify({
      secret: professional.totpSecret,
      encoding: 'base32',
      token
    });

    if (!verified) return res.status(401).json({ error: 'Invalid TOTP code' });

    // Ativa o TOTP se for a primeira verificação
    if (!professional.totpEnabled) {
      await prisma.professional.update({
        where: { id: userId },
        data: { totpEnabled: true }
      });
    }

    const authToken = jwt.sign(
      { sub: professional.id, email: professional.email },
      PRIVATE_KEY,
      { algorithm: 'RS256', expiresIn: '2h' }
    );

    res.json({ token: authToken });
  } catch (error) {
    res.status(500).json({ error: 'Verification failed' });
  }
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/me', authenticateJWT, (req: any, res) => {
  res.json(req.user);
});

if (process.env.NODE_ENV !== 'test') {
  app.listen(port, () => {
    console.log(`Backend VHSaude running on port ${port}`);
  });
}
