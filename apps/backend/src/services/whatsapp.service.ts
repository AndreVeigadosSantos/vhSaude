import { Professional, Patient, Request } from '@prisma/client';

/**
 * Parâmetros para geração de link WhatsApp
 */
interface WhatsAppLinkParams {
  professional: Professional;
  patient: Patient;
  request: Request;
}

/**
 * T700: Gera link wa.me/ pré-formatado com message sanitizada
 * 
 * Função que cria um link WhatsApp com mensagem pré-formatada
 * para notificar profissional de uma nova solicitação de atendimento.
 * 
 * @param params - Contém profissional, paciente e solicitação
 * @returns URL wa.me formatada com message encoded
 * @throws Error se telefone do profissional não existir
 */
export const generateWhatsAppLink = (params: WhatsAppLinkParams): string => {
  const { professional, patient, request } = params;

  // Extrair número (remover símbolos: 11999999999)
  const phone = professional.phone?.replace(/\D/g, '');

  if (!phone) {
    throw new Error('Professional phone not found');
  }

  if (!isValidBrazilianPhone(phone)) {
    throw new Error(`Invalid Brazilian phone format: ${phone}`);
  }

  // Mensagem pré-formatada em português
  const message = `Olá! Tenho uma solicitação de atendimento para você.

Paciente: ${patient.name}
Solicitação ID: ${request.id}

Por favor, confirme sua disponibilidade.

Acesse: https://vhsaude.com/requests/${request.id}`;

  // URL encode
  const encodedMessage = encodeURIComponent(message);

  // Retornar link wa.me (formato Brasil: +55)
  return `https://wa.me/55${phone}?text=${encodedMessage}`;
};

/**
 * T700: Valida se telefone é brasileiro válido
 * 
 * Telefone brasileiro deve ter 11 dígitos e começar com 
 * DDD válido (ex: 11, 21, 31, etc)
 * 
 * @param phone - String com telefone (pode ter formatação)
 * @returns true se telefone é válido
 */
export const isValidBrazilianPhone = (phone: string): boolean => {
  // Remove tudo que não é dígito
  const cleaned = phone.replace(/\D/g, '');

  // Deve ter exatamente 11 dígitos
  if (cleaned.length !== 11) {
    return false;
  }

  // Deve começar com 1 (primeiro dígito do DDD)
  // Telefones brasileiros: DDD (2 dígitos) + 9? + 8 dígitos
  // Válido começar com 11-99 (primeiros 2 dígitos são DDD)
  const validDDD = /^(11|12|13|14|15|16|17|18|19|21|22|24|27|28|31|32|33|34|35|37|38|41|42|43|44|45|46|47|48|49|51|53|54|55|61|62|64|67|68|69|82|83|84|86|87|88|89|92|93|94|97|98|99)/.test(cleaned);

  return validDDD;
};

/**
 * T700: Extrai número de telefone em formato limpo
 * 
 * Remove formatação de telefone, deixando apenas dígitos
 * 
 * @param phone - Telefone formatado ou não
 * @returns Telefone com apenas dígitos
 */
export const extractPhoneNumber = (phone: string): string => {
  return phone.replace(/\D/g, '');
};

/**
 * T700: Formata telefone para exibição amigável
 * 
 * Formata telefone 11999999999 para (11) 99999-9999
 * 
 * @param phone - Telefone em formato limpo (11 dígitos)
 * @returns Telefone formatado
 */
export const formatPhoneDisplay = (phone: string): string => {
  const cleaned = phone.replace(/\D/g, '');
  
  if (cleaned.length !== 11) {
    return phone;
  }

  return `(${cleaned.substring(0, 2)}) ${cleaned.substring(2, 7)}-${cleaned.substring(7)}`;
};
