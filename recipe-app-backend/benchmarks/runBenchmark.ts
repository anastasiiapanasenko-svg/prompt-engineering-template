import 'dotenv/config'

import { readFile } from 'node:fs/promises'
import { z } from 'zod'

import {
  analyzeNutrition,
  nutritionMetrics,
  type NutritionMetric,
} from '../src/services/nutritionAiService.js'

const benchmarkCaseSchema = z.object({
  id: z.string().min(1),
  ingredients: z
    .array(z.object({ name: z.string().min(1), grams: z.number().positive() }))
    .min(1),
  expected: z.object({
    calories: z.number().nonnegative(),
    protein: z.number().nonnegative(),
    fats: z.number().nonnegative(),
    carbs: z.number().nonnegative(),
    tags: z.array(z.enum(['vegetarian', 'vegan', 'gluten-free'])),
  }),
})

const metricFields = ['calories', 'protein', 'fats', 'carbs'] as const
type NumericMetric = (typeof metricFields)[number]

async function runBenchmark() {
  const file = new URL('./golden-dataset.json', import.meta.url)
  const rawDataset: unknown = JSON.parse(await readFile(file, 'utf8'))
  const dataset = z.array(benchmarkCaseSchema).min(10).parse(rawDataset)
  const metrics: NutritionMetric[] = [...nutritionMetrics]
  const absoluteErrors: Record<NumericMetric, number> = {
    calories: 0,
    protein: 0,
    fats: 0,
    carbs: 0,
  }
  let exactTagMatches = 0
  const tagMismatches: Array<{
    id: string
    actual: string[]
    expected: string[]
  }> = []

  console.log(`Running Gemini nutrition benchmark (${dataset.length} cases)`)
  for (const [index, item] of dataset.entries()) {
    const result = await analyzeNutrition({
      scenario: 'ingredients',
      ingredients: item.ingredients,
      metrics,
    })

    if (!result.reasoning.trim()) {
      throw new Error(`Case "${item.id}" returned empty reasoning.`)
    }

    for (const metric of metricFields) {
      const observed = result[metric]
      if (typeof observed !== 'number' || !Number.isFinite(observed)) {
        throw new Error(`Case "${item.id}" omitted ${metric}.`)
      }
      absoluteErrors[metric] += Math.abs(observed - item.expected[metric])
    }

    const actualTags = new Set(result.tags ?? [])
    const expectedTags = new Set(item.expected.tags)
    if (
      actualTags.size === expectedTags.size &&
      [...expectedTags].every((tag) => actualTags.has(tag))
    ) {
      exactTagMatches += 1
    } else {
      tagMismatches.push({
        id: item.id,
        actual: [...actualTags].sort(),
        expected: [...expectedTags].sort(),
      })
    }

    console.log(
      `[${index + 1}/${dataset.length}] ${item.id}: reasoning present`,
    )
  }

  console.log('\nMean Absolute Error (MAE)')
  for (const metric of metricFields) {
    console.log(
      `  ${metric}: ${(absoluteErrors[metric] / dataset.length).toFixed(2)} ${metric === 'calories' ? 'kcal' : 'g'}`,
    )
  }
  console.log(
    `Dietary tag exact-match accuracy: ${((exactTagMatches / dataset.length) * 100).toFixed(1)}% (${exactTagMatches}/${dataset.length})`,
  )
  if (tagMismatches.length > 0) {
    console.log('\nDietary tag mismatches')
    for (const mismatch of tagMismatches) {
      console.log(
        `  ${mismatch.id}: actual=[${mismatch.actual.join(', ')}], expected=[${mismatch.expected.join(', ')}]`,
      )
    }
  }
}

runBenchmark().catch((error: unknown) => {
  console.error('AI benchmark failed:', error)
  process.exitCode = 1
})
