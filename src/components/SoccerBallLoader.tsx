import Emoji from './Emoji';
interface SoccerBallLoaderProps {
  visible?: boolean;
  message?: string;
  inline?: boolean; // true: 화면 전체를 덮지 않고 그 자리에만 표시
}

export default function SoccerBallLoader({ visible = true, message = '잠시만 기다려주세요...', inline = false }: SoccerBallLoaderProps) {
  if (!visible) return null;

  return (
    <div className={inline ? 'loading-inline' : 'loading-overlay'} role="status">
      <div style={{ position: 'relative', width: '120px', height: '60px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span className="soccer-ball-loader"><Emoji char="⚽" /></span>
      </div>
      <div style={{ 
        marginTop: '12px', 
        fontSize: '14px', 
        fontWeight: 'bold', 
        color: '#191f28',
        letterSpacing: '-0.3px',
        textAlign: 'center'
      }}>
        {message}
      </div>
    </div>
  );
}

