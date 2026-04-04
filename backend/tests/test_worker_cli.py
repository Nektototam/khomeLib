from types import SimpleNamespace

from app import worker


def test_build_parser_accepts_batch_flag() -> None:
    args = worker.build_parser().parse_args(["--batch"])

    assert args.batch is True


def test_resolve_worker_run_options_enables_batch_exit_and_short_poll() -> None:
    options = worker.resolve_worker_run_options(
        SimpleNamespace(
            once=False,
            max_jobs=None,
            poll_timeout=None,
            idle_exit=False,
            batch=True,
        )
    )

    assert options == worker.WorkerRunOptions(
        once=False,
        max_jobs=None,
        poll_timeout=1,
        exit_on_idle=True,
        batch=True,
    )


def test_resolve_worker_run_options_keeps_explicit_poll_timeout_in_batch() -> None:
    options = worker.resolve_worker_run_options(
        SimpleNamespace(
            once=False,
            max_jobs=None,
            poll_timeout=7,
            idle_exit=False,
            batch=True,
        )
    )

    assert options.poll_timeout == 7
    assert options.exit_on_idle is True
