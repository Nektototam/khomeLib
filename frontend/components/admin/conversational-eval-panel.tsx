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
import { ErrorState } from "@/components/ui/error-state";
import { LoadingState } from "@/components/ui/loading-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { runConversationalEval } from "@/lib/api/admin";
import type { EvalMetricDto, EvalRunResponse } from "@/lib/types/admin";

function formatAccuracy(value: number | null): string {
  if (value === null) {
    return "—";
  }
  return `${(value * 100).toFixed(1)}%`;
}

function MetricRow({ metric }: { metric: EvalMetricDto }) {
  const citationOk = metric.citation_passed === metric.expected_citation_pass;
  const synthesisExpected = metric.expected_synthesis_pass !== null;
  const synthesisOk = synthesisExpected
    ? metric.synthesis_passed === metric.expected_synthesis_pass
    : null;

  return (
    <TableRow>
      <TableCell className="font-medium">{metric.name}</TableCell>
      <TableCell>
        <span className={citationOk ? "text-green-600" : "text-red-600"}>
          {metric.citation_passed ? "PASS" : "FAIL"}
        </span>
        <span className="text-muted-foreground ml-2">
          (ожид. {metric.expected_citation_pass ? "PASS" : "FAIL"})
        </span>
      </TableCell>
      <TableCell>{formatAccuracy(metric.citation_score)}</TableCell>
      <TableCell>
        {synthesisExpected ? (
          <span className={synthesisOk ? "text-green-600" : "text-red-600"}>
            {metric.synthesis_passed ? "PASS" : "FAIL"}
          </span>
        ) : (
          <span className="text-muted-foreground">N/A</span>
        )}
        {synthesisExpected && (
          <span className="text-muted-foreground ml-2">
            (ожид. {metric.expected_synthesis_pass ? "PASS" : "FAIL"})
          </span>
        )}
      </TableCell>
      <TableCell>
        {metric.synthesis_score !== null
          ? formatAccuracy(metric.synthesis_score)
          : "—"}
      </TableCell>
    </TableRow>
  );
}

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
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Пример</TableHead>
                    <TableHead>Citation</TableHead>
                    <TableHead>Citation score</TableHead>
                    <TableHead>Synthesis</TableHead>
                    <TableHead>Synthesis score</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.metrics.map((metric) => (
                    <MetricRow key={metric.name} metric={metric} />
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
