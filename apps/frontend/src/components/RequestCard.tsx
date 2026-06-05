import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

interface RequestCardProps {
  request: any;
  onUpdate: () => void;
}

/**
 * T701: RequestCard Component
 * T411: Updated with Payment button
 * 
 * Componente que exibe uma solicitação de atendimento com:
 * - Status (pending, confirmed, completed, paid, cancelled)
 * - Ações disponíveis (confirmar, marcar realizado, notificar WhatsApp, pagar)
 * - Link WhatsApp dinâmico gerado pelo backend
 * - Botão "Pagar" para iniciar pagamento via Stripe
 */
export const RequestCard: React.FC<RequestCardProps> = ({ request, onUpdate }) => {
  const navigate = useNavigate();
  const [waLink, setWaLink] = useState<string>('');
  const [isLoadingWaLink, setIsLoadingWaLink] = useState(false);
  const [waLinkError, setWaLinkError] = useState<string | null>(null);
  const token = localStorage.getItem('token');

  /**
   * T702: Gerar WhatsApp link quando componente monta
   */
  useEffect(() => {
    const generateWALink = async () => {
      try {
        setIsLoadingWaLink(true);
        setWaLinkError(null);

        const res = await fetch('http://localhost:3001/api/requests/generate-wa-link', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            requestId: request.id,
          }),
        });

        if (!res.ok) {
          throw new Error(`Failed to generate WA link: ${res.statusText}`);
        }

        const data = await res.json();
        setWaLink(data.waLink);
      } catch (err: any) {
        setWaLinkError(err.message || 'Falha ao gerar link WhatsApp');
      } finally {
        setIsLoadingWaLink(false);
      }
    };

    if (request.id && token) {
      generateWALink();
    }
  }, [request.id, token]);

  const handleConfirm = async () => {
    try {
      const res = await fetch(`http://localhost:3001/api/requests/${request.id}/confirm`, {
        method: 'PATCH',
        headers: { 
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}` 
        },
      });

      if (res.ok) {
        onUpdate();
      } else {
        alert('Erro ao confirmar atendimento');
      }
    } catch (err) {
      alert('Erro ao confirmar atendimento');
    }
  };

  const handleComplete = async () => {
    try {
      const photoUrl = "https://vhsaude-s3.amazonaws.com/mock-upload.jpg";

      const res = await fetch(`http://localhost:3001/api/requests/${request.id}/complete`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ photoUrl }),
      });

      if (res.ok) {
        onUpdate();
      } else {
        alert('Erro ao marcar como realizado');
      }
    } catch (err) {
      alert('Erro ao marcar como realizado');
    }
  };

  const handleWhatsAppClick = (e: React.MouseEvent) => {
    if (!waLink) {
      e.preventDefault();
      alert(waLinkError || 'Aguarde o carregamento do link WhatsApp');
    }
  };

  const statusColors: Record<string, string> = {
    pending: 'bg-blue-100 text-blue-700',
    confirmed: 'bg-orange-100 text-orange-700',
    completed: 'bg-green-100 text-green-700',
    paid: 'bg-green-100 text-green-700',
    cancelled: 'bg-red-100 text-red-700',
  };

  return (
    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
      <div className="flex-1">
        <div className="flex items-center gap-2 mb-1">
          <span
            className={`text-xs font-bold px-2 py-0.5 rounded-full uppercase ${
              statusColors[request.status] || statusColors.pending
            }`}
          >
            {request.status}
          </span>
          <span className="text-gray-400 text-sm">
            • {new Date(request.createdAt).toLocaleDateString()}
          </span>
        </div>
        <h3 className="font-bold text-gray-900">{request.patient?.name || 'Paciente'}</h3>
        <p className="text-sm text-gray-600">Negociação via WhatsApp</p>
      </div>

      <div className="flex gap-2 w-full md:w-auto flex-wrap md:flex-nowrap">
        {request.status === 'pending' && (
          <button
            onClick={handleConfirm}
            className="flex-1 md:flex-none bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium transition-colors text-sm"
          >
            Confirmar
          </button>
        )}

        {request.status === 'confirmed' && (
          <button
            onClick={handleComplete}
            className="flex-1 md:flex-none bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg font-medium transition-colors text-sm"
          >
            Realizado
          </button>
        )}

        {/* T411: Botão de Pagamento após atendimento realizado */}
        {(request.status === 'completed' || request.status === 'paid') && (
          <button
            onClick={() => navigate(`/payment/${request.id}`)}
            className="flex-1 md:flex-none bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg font-medium transition-colors text-sm"
          >
            💳 Pagar
          </button>
        )}

        {/* T701: Botão WhatsApp Melhorado com link dinâmico */}
        {waLink ? (
          <a
            href={waLink}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 md:flex-none bg-green-500 hover:bg-green-600 text-white px-4 py-2 rounded-lg font-medium text-center transition-colors text-sm"
          >
            📱 Notificar WhatsApp
          </a>
        ) : isLoadingWaLink ? (
          <button
            disabled
            className="flex-1 md:flex-none bg-gray-300 text-gray-600 px-4 py-2 rounded-lg font-medium text-center text-sm cursor-not-allowed"
          >
            ⏳ Carregando...
          </button>
        ) : (
          <button
            onClick={handleWhatsAppClick}
            disabled
            className="flex-1 md:flex-none bg-red-300 text-red-700 px-4 py-2 rounded-lg font-medium text-center text-sm cursor-not-allowed"
            title={waLinkError || 'Erro ao gerar link'}
          >
            ⚠️ Erro
          </button>
        )}
      </div>
    </div>
  );
};
