import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

/**
 * T411: PaymentInitiation Component
 * 
 * Componente para iniciar pagamento via Stripe Checkout
 * - Exibe input de valor
 * - Chama POST /api/payments/create-session
 * - Redireciona para Stripe Checkout
 */
export const PaymentInitiation: React.FC = () => {
  const { requestId } = useParams<{ requestId: string }>();
  const navigate = useNavigate();
  const token = localStorage.getItem('token');

  const [amount, setAmount] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>('');

  const handlePayment = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!amount || parseFloat(amount) <= 0) {
      setErrorMessage('Por favor, insira um valor válido');
      return;
    }

    if (!requestId || !token) {
      setErrorMessage('Dados da solicitação não encontrados');
      return;
    }

    setIsLoading(true);
    setErrorMessage('');

    try {
      const amountInReais = parseFloat(amount);

      const res = await fetch('http://localhost:3001/api/payments/create-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          requestId,
          amount: amountInReais,
        }),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || 'Falha ao criar sessão de pagamento');
      }

      const data = await res.json();

      // Redirecionar para Stripe Checkout
      if (data.url) {
        window.location.href = data.url;
      } else if (data.sessionId) {
        // Fallback: navegar para página de sucesso
        navigate(`/payment/success?session_id=${data.sessionId}&request_id=${requestId}`);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro ao processar pagamento');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4 py-8">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2 text-center">💳 Realizar Pagamento</h1>
        <p className="text-gray-600 text-center mb-8">
          Insira o valor do atendimento e proceda para o pagamento seguro
        </p>

        <form onSubmit={handlePayment} className="space-y-6">
          {/* Amount Input */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              Valor do Atendimento (R$)
            </label>
            <div className="relative">
              <span className="absolute left-4 top-3 text-gray-600 font-semibold">R$</span>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
                step="0.01"
                min="0"
                disabled={isLoading}
                className="w-full pl-12 pr-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed"
              />
            </div>
            <p className="text-xs text-gray-500 mt-2">
              💡 Valor será dividido: 20% para VHSaude, 80% para o profissional
            </p>
          </div>

          {/* Commission Breakdown (if amount is entered) */}
          {amount && parseFloat(amount) > 0 && (
            <div className="bg-blue-50 rounded-lg p-4 space-y-2">
              <p className="text-sm font-semibold text-gray-700">Resumo do Pagamento:</p>
              <div className="flex justify-between text-sm text-gray-600">
                <span>Valor Total:</span>
                <span className="font-semibold text-gray-900">R$ {parseFloat(amount).toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm text-gray-600">
                <span>Comissão VHSaude (20%):</span>
                <span className="font-semibold text-red-600">R$ {(parseFloat(amount) * 0.20).toFixed(2)}</span>
              </div>
              <div className="border-t border-blue-200 pt-2 flex justify-between text-sm font-semibold">
                <span>Profissional Recebe (80%):</span>
                <span className="text-green-600">R$ {(parseFloat(amount) * 0.80).toFixed(2)}</span>
              </div>
            </div>
          )}

          {/* Error Message */}
          {errorMessage && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3">
              <p className="text-sm text-red-700">❌ {errorMessage}</p>
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isLoading || !amount || parseFloat(amount) <= 0}
            className={`w-full py-3 rounded-lg font-bold text-white transition-colors ${
              isLoading || !amount || parseFloat(amount) <= 0
                ? 'bg-gray-400 cursor-not-allowed'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {isLoading ? '⏳ Abrindo Stripe...' : '💳 Pagar com Cartão'}
          </button>

          {/* Cancel Button */}
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="w-full py-2 text-gray-600 hover:text-gray-900 font-semibold transition-colors"
          >
            Cancelar
          </button>
        </form>

        {/* Security Badge */}
        <div className="mt-6 p-4 bg-green-50 rounded-lg text-center text-sm text-gray-600">
          <p>🔒 Pagamento seguro processado por Stripe</p>
          <p className="mt-2 text-xs">Seus dados de cartão nunca são armazenados em nossos servidores</p>
        </div>
      </div>
    </div>
  );
};

export default PaymentInitiation;
