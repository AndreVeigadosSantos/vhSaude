import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

/**
 * T414: PaymentConfirmation Component
 * 
 * Componente que:
 * 1. Exibe confirmação de pagamento bem-sucedido
 * 2. Mostra detalhes da transação
 * 3. Redireciona para formulário de avaliação
 * 4. Trata erros de pagamento
 */
export const PaymentConfirmation: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  
  const [paymentStatus, setPaymentStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [paymentDetails, setPaymentDetails] = useState<any>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [redirectCountdown, setRedirectCountdown] = useState<number>(5);

  const sessionId = searchParams.get('session_id');
  const requestId = searchParams.get('request_id');
  const token = localStorage.getItem('token');

  /**
   * T414: Verificar status do pagamento via webhook/API
   */
  useEffect(() => {
    const verifyPayment = async () => {
      try {
        if (!sessionId || !requestId) {
          setPaymentStatus('error');
          setErrorMessage('Parâmetros de sessão ausentes');
          return;
        }

        // Chamar API para confirmar pagamento
        const res = await fetch(
          `http://localhost:3001/api/payments/verify-session?session_id=${sessionId}&request_id=${requestId}`,
          {
            method: 'GET',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (!res.ok) {
          throw new Error(`Falha ao verificar pagamento: ${res.statusText}`);
        }

        const data = await res.json();

        if (data.status === 'completed' || data.status === 'paid') {
          setPaymentStatus('success');
          setPaymentDetails(data);
        } else if (data.status === 'pending') {
          setPaymentStatus('loading');
          setErrorMessage('Pagamento ainda está sendo processado. Aguarde...');
        } else {
          setPaymentStatus('error');
          setErrorMessage(data.error || 'Pagamento não foi confirmado');
        }
      } catch (err: any) {
        setPaymentStatus('error');
        setErrorMessage(err.message || 'Erro ao verificar pagamento');
      }
    };

    verifyPayment();
  }, [sessionId, requestId, token]);

  /**
   * T414: Countdown para redirecionamento automático
   */
  useEffect(() => {
    if (paymentStatus === 'success' && redirectCountdown > 0) {
      const timer = setTimeout(() => {
        setRedirectCountdown(redirectCountdown - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }

    if (redirectCountdown === 0 && paymentStatus === 'success') {
      // Redirecionar para página de avaliação
      navigate(`/evaluate/${requestId}`);
    }
  }, [redirectCountdown, paymentStatus, requestId, navigate]);

  const handleRedirectNow = () => {
    navigate(`/evaluate/${requestId}`);
  };

  const handleReturnHome = () => {
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-8">
        {/* Loading State */}
        {paymentStatus === 'loading' && (
          <div className="text-center">
            <div className="mb-6">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-blue-100 rounded-full animate-spin">
                <div className="w-12 h-12 bg-white rounded-full" />
              </div>
            </div>
            <h1 className="text-2xl font-bold text-gray-900 mb-2">Processando Pagamento</h1>
            <p className="text-gray-600">Estamos confirmando sua transação...</p>
            {errorMessage && (
              <p className="text-sm text-blue-600 mt-4 bg-blue-50 p-3 rounded">{errorMessage}</p>
            )}
          </div>
        )}

        {/* Success State */}
        {paymentStatus === 'success' && (
          <div className="text-center">
            <div className="mb-6">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-green-100 rounded-full">
                <svg
                  className="w-8 h-8 text-green-600"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
              </div>
            </div>

            <h1 className="text-3xl font-bold text-gray-900 mb-2">Pagamento Confirmado!</h1>
            <p className="text-gray-600 mb-6">Obrigado pela sua confiança</p>

            {/* Transaction Details */}
            {paymentDetails && (
              <div className="bg-gray-50 rounded-lg p-4 mb-6 text-left space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-600">Valor:</span>
                  <span className="font-semibold text-gray-900">
                    R$ {(paymentDetails.amount / 100).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Comissão VHSaude:</span>
                  <span className="font-semibold text-gray-900">
                    R$ {(paymentDetails.commission / 100).toFixed(2)} (20%)
                  </span>
                </div>
                <div className="border-t border-gray-200 pt-3 flex justify-between">
                  <span className="text-gray-600">Profissional recebe:</span>
                  <span className="font-bold text-green-600">
                    R$ {((paymentDetails.amount - paymentDetails.commission) / 100).toFixed(2)} (80%)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">ID Transação:</span>
                  <span className="text-xs font-mono text-gray-600">
                    {paymentDetails.stripePaymentId?.substring(0, 12)}...
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-2 mb-4 text-sm text-gray-600">
              <p>✅ Profissional foi notificado do atendimento</p>
              <p>💰 Saldo será creditado em 1-2 dias úteis</p>
              <p>⭐ Agora avalie o atendimento para ajudar outros pacientes</p>
            </div>

            {/* Countdown */}
            <div className="bg-blue-50 rounded-lg p-3 mb-6">
              <p className="text-sm text-blue-900">
                Redirecionando para avaliação em <span className="font-bold">{redirectCountdown}s</span>...
              </p>
            </div>

            {/* Action Buttons */}
            <button
              onClick={handleRedirectNow}
              className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-3 rounded-lg mb-3 transition-colors"
            >
              ⭐ Avaliar Agora
            </button>

            <button
              onClick={handleReturnHome}
              className="w-full border border-gray-300 hover:bg-gray-50 text-gray-700 font-semibold py-3 rounded-lg transition-colors"
            >
              Voltar para Início
            </button>
          </div>
        )}

        {/* Error State */}
        {paymentStatus === 'error' && (
          <div className="text-center">
            <div className="mb-6">
              <div className="inline-flex items-center justify-center w-16 h-16 bg-red-100 rounded-full">
                <svg
                  className="w-8 h-8 text-red-600"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </div>
            </div>

            <h1 className="text-2xl font-bold text-gray-900 mb-2">Erro no Pagamento</h1>
            <p className="text-gray-600 mb-4">{errorMessage}</p>

            <div className="bg-red-50 rounded-lg p-4 mb-6">
              <p className="text-sm text-red-800">
                ⚠️ Seu cartão não foi cobrado. Nenhum valor foi descontado.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-sm text-gray-600">
                Entre em contato com nosso suporte se o problema persistir.
              </p>
              <p className="text-xs text-gray-500">Email: suporte@vhsaude.com</p>
            </div>

            {/* Action Buttons */}
            <button
              onClick={handleReturnHome}
              className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-3 rounded-lg mt-6 transition-colors"
            >
              Tentar Novamente
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default PaymentConfirmation;
