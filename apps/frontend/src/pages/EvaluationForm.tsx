import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';

/**
 * T062 / T414: EvaluationForm Component
 * 
 * Formulário que paciente preenche após pagamento concluído:
 * - Stars (1-5)
 * - Comentário (opcional)
 * - Envio para backend
 * - Redirecionamento após sucesso
 */
export const EvaluationForm: React.FC = () => {
  const { requestId } = useParams<{ requestId: string }>();
  const navigate = useNavigate();
  const token = localStorage.getItem('token');

  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [requestData, setRequestData] = useState<any>(null);
  const [isLoadingRequest, setIsLoadingRequest] = useState(true);

  /**
   * Buscar dados da solicitação (para exibir profissional)
   */
  useEffect(() => {
    const fetchRequest = async () => {
      try {
        const res = await fetch(`http://localhost:3001/api/requests/${requestId}`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (res.ok) {
          const data = await res.json();
          setRequestData(data);
        }
      } catch (err) {
        console.error('Failed to fetch request');
      } finally {
        setIsLoadingRequest(false);
      }
    };

    if (requestId && token) {
      fetchRequest();
    }
  }, [requestId, token]);

  /**
   * T061: Submeter avaliação
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (rating === 0) {
      setErrorMessage('Por favor, selecione uma classificação');
      return;
    }

    setIsLoading(true);
    setErrorMessage('');

    try {
      const res = await fetch('http://localhost:3001/api/evaluations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          requestId,
          rating,
          comment: comment.trim() || null,
        }),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || 'Falha ao enviar avaliação');
      }

      setIsSubmitted(true);

      // Redirecionar para dashboard após 2 segundos
      setTimeout(() => {
        navigate('/dashboard');
      }, 2000);
    } catch (err: any) {
      setErrorMessage(err.message || 'Erro ao enviar avaliação');
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoadingRequest) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin inline-block w-12 h-12 border-4 border-blue-200 border-t-blue-600 rounded-full mb-4" />
          <p className="text-gray-600">Carregando avaliação...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4 py-8">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-8">
        {!isSubmitted ? (
          <>
            <h1 className="text-3xl font-bold text-gray-900 mb-2 text-center">⭐ Avalie o Atendimento</h1>
            <p className="text-gray-600 text-center mb-6">
              Sua opinião ajuda outros pacientes a encontrar profissionais qualificados
            </p>

            {/* Profissional Info */}
            {requestData?.professional && (
              <div className="bg-blue-50 rounded-lg p-4 mb-6 text-center">
                <h2 className="font-semibold text-gray-900">{requestData.professional.name}</h2>
                <p className="text-sm text-gray-600">Enfermeiro(a) especializado</p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Star Rating */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-3 text-center">
                  Qual foi sua experiência?
                </label>
                <div className="flex justify-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      className="transition-transform hover:scale-110"
                    >
                      <span
                        className={`text-4xl ${
                          star <= (hoverRating || rating)
                            ? 'text-yellow-400'
                            : 'text-gray-300'
                        }`}
                      >
                        ★
                      </span>
                    </button>
                  ))}
                </div>

                {/* Star Labels */}
                <div className="mt-3 text-center">
                  {rating > 0 && (
                    <p className="text-sm font-semibold text-gray-700">
                      {rating === 1 && 'Muito ruim'}
                      {rating === 2 && 'Ruim'}
                      {rating === 3 && 'Bom'}
                      {rating === 4 && 'Muito bom'}
                      {rating === 5 && 'Excelente!'}
                    </p>
                  )}
                </div>
              </div>

              {/* Comment */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Comentário (opcional)
                </label>
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Compartilhe sua experiência... Profissionalismo, atendimento, pontualidade, etc."
                  maxLength={500}
                  rows={4}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
                <p className="text-xs text-gray-500 mt-1">
                  {comment.length}/500 caracteres
                </p>
              </div>

              {/* Error Message */}
              {errorMessage && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                  <p className="text-sm text-red-700">{errorMessage}</p>
                </div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isLoading || rating === 0}
                className={`w-full py-3 rounded-lg font-bold text-white transition-colors ${
                  isLoading || rating === 0
                    ? 'bg-gray-400 cursor-not-allowed'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {isLoading ? '⏳ Enviando...' : '✅ Enviar Avaliação'}
              </button>

              {/* Skip Button */}
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="w-full py-2 text-gray-600 hover:text-gray-900 font-semibold transition-colors"
              >
                Pular por enquanto
              </button>
            </form>

            {/* Info Box */}
            <div className="mt-6 p-4 bg-blue-50 rounded-lg text-center text-sm text-gray-600">
              <p>💡 Avaliações ajudam manter a qualidade da plataforma</p>
              <p className="mt-2">Todas as avaliações são públicas e verificadas</p>
            </div>
          </>
        ) : (
          <>
            {/* Success State */}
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

              <h1 className="text-2xl font-bold text-gray-900 mb-2">Obrigado!</h1>
              <p className="text-gray-600 mb-4">Sua avaliação foi registrada com sucesso</p>

              <div className="bg-green-50 rounded-lg p-4 mb-6">
                <p className="text-sm text-green-800">
                  ✅ {requestData?.professional?.name} foi notificado sobre sua avaliação
                </p>
              </div>

              <p className="text-sm text-gray-600 mb-6">
                Você será redirecionado em breve...
              </p>

              <button
                onClick={() => navigate('/dashboard')}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-lg transition-colors"
              >
                Ir para Dashboard
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default EvaluationForm;
