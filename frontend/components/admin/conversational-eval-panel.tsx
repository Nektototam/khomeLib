"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingState } from "@/components/ui/loading-state";
import { runConversationalEval } from "@/lib/api/admin";
import type { EvalMetricDto, EvalRunResponse } from "@/lib/types/admin";
import { type LegacyColumnDef as ColumnDef } from "@tanstack/react-table/legacy";

function formatAccuracy(value: number | null): string {
  if (value === null) {
    return "—";
  }
  return `${(value * 100).toFixed(1)}%`;
}

function PassFail({
  passed,
  expected,
}: {
  passed: boolean | null;
  expected: boolean | null;
}) {
  if (expected === null || passed === null) {
    return <span className="text-muted-foreground">N/A</span>;
  }

  const ok = passed === expected;

  return (
    <>
      <span className={ok ? "text-[var(--accent-strong)]" : "text-[var(--danger)]"}>
        {passed ? "PASS" : "FAIL"}
      </span>
      <span className="text-muted-foreground ml-2">
        (ожид. {expected ? "PASS" : "FAIL"})
      </span>
    </>
  );
}

const evalMetricColumns: ColumnDef<EvalMetricDto>[] = [
  {
    accessorKey: "name",
    header: "Пример",
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
  },
  {
    id: "citation",
    header: "Citation",
    cell: ({ row }) => (
      <PassFail
        passed={row.original.citation_passed}
        expected={row.original.expected_citation_pass}
      />
    ),
  },
  {
    accessorKey: "citation_score",
    header: "Citation score",
    cell: ({ row }) => formatAccuracy(row.original.citation_score),
  },
  {
    id: "synthesis",
    header: "Synthesis",
    cell: ({ row }) => (
      <PassFail
        passed={row.original.synthesis_passed}
        expected={row.original.expected_synthesis_pass}
      />
    ),
  },
  {
    accessorKey: "synthesis_score",
    header: "Synthesis score",
    cell: ({ row }) => formatAccuracy(row.original.synthesis_score),
  },
];

export function ConversationalEvalPanel() {
  const [result, setResult] = useState<EvalRunResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRun() {
    setLoading(true);
    setError(null);
    try {
      const data = await runConversationalEval();
      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка запуска eval",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            Conversational eval
          </h2>
          <p className="text-muted-foreground">
            Запуск golden dataset через LLM-as-judge.
          </p>
        </div>
        <Button onClick={handleRun} disabled={loading}>
          {loading ? "Запуск…" : "Запустить eval"}
        </Button>
      </div>

      {loading && <LoadingState title="Запуск…" description="Оцениваем golden dataset через LLM-as-judge." />}
      {error && <ErrorState title="Ошибка" description={error} />}

      {result && (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Примеров</CardDescription>
                <CardTitle className="text-3xl">{result.total}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-muted-foreground text-sm">
                  citation: {result.citation_passed} pass /{" "}
                  {result.citation_failed} fail
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Citation accuracy</CardDescription>
                <CardTitle className="text-3xl">
                  {formatAccuracy(result.citation_accuracy)}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-muted-foreground text-sm">
                  соответствие ожиданиям
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Synthesis accuracy</CardDescription>
                <CardTitle className="text-3xl">
                  {formatAccuracy(result.synthesis_accuracy)}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-muted-foreground text-sm">
                  {result.synthesis_passed + result.synthesis_failed > 0
                    ? `${result.synthesis_passed} pass / ${result.synthesis_failed} fail`
                    : "нет примеров"}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Метрики по примерам</CardTitle>
              <CardDescription>
                run_at: {new Date(result.run_at).toLocaleString("ru-RU")}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable
                columns={evalMetricColumns}
                data={result.metrics}
                getRowId={(row) => row.name}
              />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
