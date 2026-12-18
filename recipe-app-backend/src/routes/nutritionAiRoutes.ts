import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'

import {
  analyzeNutrition,
  NutritionAiConfigurationError,
  nutritionMetrics,
} from '../services/nutritionAiService.js'

const recipeSchema = z.object({
  name: z.string().trim().min(1).max(200),
  servings: z.number().int().positive().max(100).optional(),
  ingredients: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100),
        quantity: z.string().trim().min(1).max(100),
      }),
    )
    .min(1)
    .max(100),
})

const requestSchema = z.discriminatedUnion('scenario', [
  z.object({
    scenario: z.literal('recipe'),
    recipeId: z.string().trim().min(1).max(100).optional(),
    recipe: recipeSchema,
    metrics: z.array(z.enum(nutritionMetrics)).min(1).max(5),
  }),
  z.object({
    scenario: z.literal('ingredients'),
    ingredients: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(100),
          grams: z.number().positive().max(100_000),
        }),
      )
      .min(1)
      .max(50),
    metrics: z.array(z.enum(nutritionMetrics)).min(1).max(5),
  }),
  z.object({
    scenario: z.literal('question'),
    question: z.string().trim().min(1).max(1200),
    metrics: z.array(z.enum(nutritionMetrics)).min(1).max(5),
  }),
])

const analysisRateLimit = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'AI analysis limit reached. Try again later.' },
})

export const nutritionAiRouter = express.Router()

nutritionAiRouter.post(
  '/analyze-nutrition',
  analysisRateLimit,
  async (request, response) => {
    const parsedRequest = requestSchema.safeParse(request.body)
    if (!parsedRequest.success) {
      response.status(400).json({
        error: 'Invalid nutrition analysis request.',
        details: parsedRequest.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      })
      return
    }

    try {
      const result = await analyzeNutrition(parsedRequest.data)
      response.json(result)
    } catch (error) {
      if (error instanceof NutritionAiConfigurationError) {
        response.status(503).json({
          error: 'Nutrition AI is not configured on this server.',
        })
        return
      }

      console.error('Nutrition AI analysis failed:', error)
      response.status(502).json({
        error: 'Nutrition AI could not complete the analysis. Try again later.',
      })
    }
  },
)
