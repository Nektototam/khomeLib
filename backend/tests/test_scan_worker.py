from types import SimpleNamespace

from app.services import scan_worker


def test_run_worker_loop_continues_after_idle_until_job_processed(monkeypatch) -> None:
    events = iter([None, SimpleNamespace(id="job-1")])

    def fake_process_next_scan_job(*, block: bool = True, timeout=None):
        return next(events)

    monkeypatch.setattr(scan_worker, "process_next_scan_job", fake_process_next_scan_job)
    monkeypatch.setattr(
        scan_worker.embedding_worker,
        "process_next_embedding_job",
        lambda **kwargs: None,
    )

    processed_jobs = scan_worker.run_worker_loop(max_jobs=1, poll_timeout=1)

    assert processed_jobs == 1


def test_run_worker_loop_can_exit_on_idle_when_requested(monkeypatch) -> None:
    monkeypatch.setattr(
        scan_worker,
        "process_next_scan_job",
        lambda **kwargs: None,
    )
    monkeypatch.setattr(
        scan_worker.embedding_worker,
        "process_next_embedding_job",
        lambda **kwargs: None,
    )

    processed_jobs = scan_worker.run_worker_loop(exit_on_idle=True, poll_timeout=1)

    assert processed_jobs == 0


def test_run_worker_loop_once_still_exits_without_job(monkeypatch) -> None:
    monkeypatch.setattr(
        scan_worker,
        "process_next_scan_job",
        lambda **kwargs: None,
    )
    monkeypatch.setattr(
        scan_worker.embedding_worker,
        "process_next_embedding_job",
        lambda **kwargs: None,
    )

    processed_jobs = scan_worker.run_worker_loop(once=True, poll_timeout=1)

    assert processed_jobs == 0


def test_run_worker_loop_processes_embedding_job_when_scan_queue_is_empty(monkeypatch) -> None:
    monkeypatch.setattr(scan_worker, "process_next_scan_job", lambda **kwargs: None)
    monkeypatch.setattr(
        scan_worker.embedding_worker,
        "process_next_embedding_job",
        lambda **kwargs: 3,
    )

    processed_jobs = scan_worker.run_worker_loop(max_jobs=1, poll_timeout=1)

    assert processed_jobs == 1