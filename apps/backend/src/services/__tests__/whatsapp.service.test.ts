import {
  generateWhatsAppLink,
  isValidBrazilianPhone,
  extractPhoneNumber,
  formatPhoneDisplay,
} from '../whatsapp.service';

/**
 * T703: Testes unitários para WhatsApp Service
 * Jest tests com coverage alvo: 100%
 */
describe('WhatsApp Service', () => {
  const mockProfessional = {
    id: 'prof-123',
    email: 'joao@saude.com',
    password: 'hashed',
    name: 'João Silva',
    totpSecret: null,
    totpEnabled: false,
    cpfEncrypted: Buffer.from('encrypted'),
    corenEncrypted: Buffer.from('encrypted'),
    photoUrl: 'https://example.com/photo.jpg',
    phone: '(11) 99999-9999',
    stripeAccountId: 'stripe-123',
    status: 'APPROVED' as const,
    specialties: 'Enfermagem,Primeiros Socorros',
    city: 'São Paulo',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPatient = {
    id: 'pat-456',
    email: 'maria@email.com',
    password: 'hashed',
    name: 'Maria Santos',
    phone: '11988888888',
    createdAt: new Date(),
  };

  const mockRequest = {
    id: 'req-789',
    status: 'pending',
    professionalId: 'prof-123',
    patientId: 'pat-456',
    professional: mockProfessional,
    patient: mockPatient,
    photoUrl: null,
    cancelReason: null,
    payment: null,
    evaluation: null,
    createdAt: new Date(),
  };

  describe('generateWhatsAppLink', () => {
    test('should generate valid wa.me URL with encoded message', () => {
      const link = generateWhatsAppLink({
        professional: mockProfessional,
        patient: mockPatient,
        request: mockRequest,
      });

      expect(link).toContain('https://wa.me/5511');
      expect(link).toContain('Maria%20Santos');
      expect(link).toContain('req-789');
      expect(link).toContain('text=');
    });

    test('should properly URL encode message', () => {
      const link = generateWhatsAppLink({
        professional: mockProfessional,
        patient: mockPatient,
        request: mockRequest,
      });

      // Verificar se espaços foram codificados
      expect(link).toContain('%20');
      // Verificar se quebra de linha foi codificada
      expect(link).toContain('%0A');
    });

    test('should throw error if professional has no phone', () => {
      const profNophone = { ...mockProfessional, phone: null };

      expect(() =>
        generateWhatsAppLink({
          professional: profNophone as any,
          patient: mockPatient,
          request: mockRequest,
        })
      ).toThrow('Professional phone not found');
    });

    test('should throw error if phone is invalid', () => {
      const profInvalidPhone = { ...mockProfessional, phone: '123' };

      expect(() =>
        generateWhatsAppLink({
          professional: profInvalidPhone,
          patient: mockPatient,
          request: mockRequest,
        })
      ).toThrow('Invalid Brazilian phone format');
    });

    test('should handle formatted phone numbers', () => {
      const profFormattedPhone = {
        ...mockProfessional,
        phone: '(11) 9999-9999', // Com formatação
      };

      const link = generateWhatsAppLink({
        professional: profFormattedPhone,
        patient: mockPatient,
        request: mockRequest,
      });

      expect(link).toContain('https://wa.me/5511');
    });

    test('should include all required information in message', () => {
      const link = generateWhatsAppLink({
        professional: mockProfessional,
        patient: mockPatient,
        request: mockRequest,
      });

      // Decodificar URL para validar conteúdo
      const decodedLink = decodeURIComponent(link);
      expect(decodedLink).toContain('Maria Santos');
      expect(decodedLink).toContain('req-789');
      expect(decodedLink).toContain('vhsaude.com');
    });
  });

  describe('isValidBrazilianPhone', () => {
    test('should accept valid formatted phone numbers', () => {
      expect(isValidBrazilianPhone('(11) 99999-9999')).toBe(true);
      expect(isValidBrazilianPhone('11 99999-9999')).toBe(true);
      expect(isValidBrazilianPhone('11999999999')).toBe(true);
    });

    test('should accept all valid DDD codes', () => {
      expect(isValidBrazilianPhone('11999999999')).toBe(true); // SP
      expect(isValidBrazilianPhone('21999999999')).toBe(true); // RJ
      expect(isValidBrazilianPhone('31999999999')).toBe(true); // MG
      expect(isValidBrazilianPhone('85999999999')).toBe(true); // CE
    });

    test('should reject invalid phone numbers', () => {
      expect(isValidBrazilianPhone('1234567890')).toBe(false); // 10 dígitos
      expect(isValidBrazilianPhone('123456789012')).toBe(false); // 12 dígitos
      expect(isValidBrazilianPhone('')).toBe(false); // vazio
      expect(isValidBrazilianPhone('01999999999')).toBe(false); // DDD inválido
    });

    test('should reject numbers with invalid DDD', () => {
      expect(isValidBrazilianPhone('00999999999')).toBe(false);
      expect(isValidBrazilianPhone('99999999999')).toBe(false); // DDD 99 não existe
    });

    test('should handle special characters gracefully', () => {
      expect(isValidBrazilianPhone('11 9 9999-9999')).toBe(true);
      expect(isValidBrazilianPhone('(11)99999-9999')).toBe(true);
    });
  });

  describe('extractPhoneNumber', () => {
    test('should remove all non-digit characters', () => {
      expect(extractPhoneNumber('(11) 99999-9999')).toBe('11999999999');
      expect(extractPhoneNumber('11-99999-9999')).toBe('11999999999');
      expect(extractPhoneNumber('11 99999-9999')).toBe('11999999999');
    });

    test('should return same number if already clean', () => {
      expect(extractPhoneNumber('11999999999')).toBe('11999999999');
    });

    test('should handle empty string', () => {
      expect(extractPhoneNumber('')).toBe('');
    });
  });

  describe('formatPhoneDisplay', () => {
    test('should format 11-digit phone correctly', () => {
      expect(formatPhoneDisplay('11999999999')).toBe('(11) 99999-9999');
      expect(formatPhoneDisplay('21988888888')).toBe('(21) 98888-8888');
    });

    test('should return original if not 11 digits', () => {
      expect(formatPhoneDisplay('123')).toBe('123');
      expect(formatPhoneDisplay('12345678901234')).toBe('12345678901234');
    });

    test('should handle formatted input', () => {
      expect(formatPhoneDisplay('(11) 99999-9999')).toBe('(11) 99999-9999');
    });
  });
});
