import './grading-status.css';

export function GradingStatus() {
  return (
    <span className="pp-grading" role="status">
      AI 批改中
      <span aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </span>
  );
}
